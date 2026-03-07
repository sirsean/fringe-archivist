#!/usr/bin/env bash
set -u

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR" || exit 1

DB_PATH="${DATABASE_URL:-./var/fringe-archivist.sqlite}"
MAX_MESSAGES_PER_RUN_VALUE="${MAX_MESSAGES_PER_RUN:-100000}"
VISION_MAX_IMAGE_BYTES_VALUE="${VISION_MAX_IMAGE_BYTES:-8388608}"
SYNC_STALL_LIMIT="${SYNC_STALL_LIMIT:-3}"
EXPORT_EVERY_BATCHES="${EXPORT_EVERY_BATCHES:-10}"

log() {
  printf '[%s] %s\n' "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" "$*"
}

count_query() {
  sqlite3 "$DB_PATH" "$1"
}

pending_sync_scopes() {
  count_query "select count(*) from sync_state where status = 'message_backfill_in_progress';"
}

sync_error_scopes() {
  count_query "select count(*) from sync_state where status = 'message_sync_error';"
}

guild_sync_status() {
  count_query "select coalesce((select status from sync_state where scope_type='guild' limit 1), 'missing');"
}

pending_attachment_fetch_count() {
  count_query "
    SELECT count(*)
    FROM message_attachments
    LEFT JOIN attachment_blobs
      ON attachment_blobs.message_id = message_attachments.message_id
      AND attachment_blobs.attachment_id = message_attachments.attachment_id
    WHERE (
      lower(coalesce(message_attachments.content_type, '')) LIKE 'image/%'
      OR lower(message_attachments.filename) LIKE '%.png'
      OR lower(message_attachments.filename) LIKE '%.jpg'
      OR lower(message_attachments.filename) LIKE '%.jpeg'
      OR lower(message_attachments.filename) LIKE '%.gif'
      OR lower(message_attachments.filename) LIKE '%.webp'
      OR lower(message_attachments.filename) LIKE '%.bmp'
    )
      AND (
        attachment_blobs.fetch_status IS NULL
        OR attachment_blobs.fetch_status IN ('pending', 'download_error')
      );
  "
}

pending_attachment_score_count() {
  count_query "
    SELECT count(*)
    FROM attachment_blobs
    LEFT JOIN attachment_vision_scores
      ON attachment_vision_scores.message_id = attachment_blobs.message_id
      AND attachment_vision_scores.attachment_id = attachment_blobs.attachment_id
    WHERE attachment_blobs.fetch_status = 'downloaded'
      AND attachment_blobs.byte_size <= ${VISION_MAX_IMAGE_BYTES_VALUE}
      AND (
        attachment_vision_scores.status IS NULL
        OR attachment_vision_scores.status = 'pending'
      );
  "
}

pending_extraction_count() {
  count_query "
    SELECT count(*)
    FROM analysis_units
    WHERE eligible_for_extraction = 1
      AND extraction_status = 'pending';
  "
}

message_count() {
  count_query "select count(*) from messages;"
}

project_candidate_count() {
  count_query "select count(*) from project_candidates;"
}

run_sync_stage() {
  local pass=0
  local stagnant=0

  while true; do
    pass=$((pass + 1))

    local before_messages before_errors before_in_progress
    before_messages="$(message_count)"
    before_errors="$(sync_error_scopes)"
    before_in_progress="$(pending_sync_scopes)"

    log "sync pass ${pass} starting (messages=${before_messages}, in_progress=${before_in_progress}, errors=${before_errors})"

    if ! MAX_MESSAGES_PER_RUN="${MAX_MESSAGES_PER_RUN_VALUE}" node ./src/cli/index.js sync:guild; then
      log "sync:guild exited non-zero on pass ${pass}; continuing after short delay"
      sleep 5
    fi

    local after_messages after_errors after_in_progress guild_status
    after_messages="$(message_count)"
    after_errors="$(sync_error_scopes)"
    after_in_progress="$(pending_sync_scopes)"
    guild_status="$(guild_sync_status)"

    log "sync pass ${pass} finished (messages=${after_messages}, in_progress=${after_in_progress}, errors=${after_errors}, guild_status=${guild_status})"

    if [[ "${guild_status}" == "message_sync_complete" && "${after_in_progress}" -eq 0 && "${after_errors}" -eq 0 ]]; then
      log "sync stage complete"
      break
    fi

    if [[ "${after_messages}" -le "${before_messages}" && "${after_errors}" -ge "${before_errors}" && "${after_in_progress}" -eq 0 ]]; then
      stagnant=$((stagnant + 1))
      log "sync stage made no measurable progress on pass ${pass} (stagnant=${stagnant}/${SYNC_STALL_LIMIT})"
    else
      stagnant=0
    fi

    if [[ "${stagnant}" -ge "${SYNC_STALL_LIMIT}" ]]; then
      log "sync stage stalled after ${SYNC_STALL_LIMIT} consecutive passes; proceeding with current archive state"
      break
    fi
  done
}

run_attachment_fetch_stage() {
  local batch=0

  while true; do
    local pending
    pending="$(pending_attachment_fetch_count)"

    if [[ "${pending}" -eq 0 ]]; then
      log "attachment fetch stage complete"
      break
    fi

    batch=$((batch + 1))
    log "attachment fetch batch ${batch} starting (pending=${pending})"

    if ! node ./src/cli/index.js attachments:fetch; then
      log "attachments:fetch exited non-zero on batch ${batch}; continuing after short delay"
      sleep 5
    fi
  done
}

run_attachment_score_stage() {
  local batch=0

  while true; do
    local pending
    pending="$(pending_attachment_score_count)"

    if [[ "${pending}" -eq 0 ]]; then
      log "attachment vision stage complete"
      break
    fi

    batch=$((batch + 1))
    log "attachment vision batch ${batch} starting (pending=${pending})"

    if ! node ./src/cli/index.js attachments:score; then
      log "attachments:score exited non-zero on batch ${batch}; continuing after short delay"
      sleep 5
    fi
  done
}

run_analysis_stage() {
  log "building analysis units"
  node ./src/cli/index.js analyze:build-units

  log "ranking analysis units"
  node ./src/cli/index.js analyze:rank
}

run_extraction_stage() {
  local batch=0

  while true; do
    local pending
    pending="$(pending_extraction_count)"

    if [[ "${pending}" -eq 0 ]]; then
      log "extraction stage complete"
      break
    fi

    batch=$((batch + 1))
    log "extraction batch ${batch} starting (pending=${pending}, candidates=$(project_candidate_count))"

    if ! node ./src/cli/index.js analyze:extract; then
      log "analyze:extract exited non-zero on batch ${batch}; continuing after short delay"
      sleep 5
    fi

    if (( batch % EXPORT_EVERY_BATCHES == 0 )); then
      log "refreshing dedupe/export after extraction batch ${batch}"
      node ./src/cli/index.js analyze:dedupe
      node ./src/cli/index.js export:markdown
    fi
  done
}

run_finalize_stage() {
  log "writing final dedupe and export artifacts"
  node ./src/cli/index.js analyze:dedupe
  node ./src/cli/index.js export:markdown
}

main() {
  log "full pipeline run starting"
  log "database=${DB_PATH} max_messages_per_run=${MAX_MESSAGES_PER_RUN_VALUE} vision_max_image_bytes=${VISION_MAX_IMAGE_BYTES_VALUE}"

  run_sync_stage
  run_attachment_fetch_stage
  run_attachment_score_stage
  run_analysis_stage
  run_extraction_stage
  run_finalize_stage

  log "full pipeline run finished"
}

main "$@"
