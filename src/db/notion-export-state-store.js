export function listNotionExportStates(db, databaseId) {
  return db
    .prepare(`
      SELECT
        database_id AS databaseId,
        project_candidate_id AS projectCandidateId,
        notion_page_id AS notionPageId,
        content_hash AS contentHash,
        last_success_at AS lastSuccessAt,
        last_attempt_at AS lastAttemptAt,
        last_error AS lastError,
        failure_count AS failureCount
      FROM notion_export_state
      WHERE database_id = ?
    `)
    .all(databaseId);
}

export function upsertNotionExportSuccess(db, state) {
  db.prepare(`
    INSERT INTO notion_export_state (
      database_id,
      project_candidate_id,
      notion_page_id,
      content_hash,
      last_success_at,
      last_attempt_at,
      last_error,
      failure_count
    )
    VALUES (
      @databaseId,
      @projectCandidateId,
      @notionPageId,
      @contentHash,
      @lastSuccessAt,
      @lastAttemptAt,
      NULL,
      0
    )
    ON CONFLICT(database_id, project_candidate_id) DO UPDATE SET
      notion_page_id = excluded.notion_page_id,
      content_hash = excluded.content_hash,
      last_success_at = excluded.last_success_at,
      last_attempt_at = excluded.last_attempt_at,
      last_error = NULL,
      failure_count = 0
  `).run({
    notionPageId: null,
    contentHash: null,
    lastSuccessAt: null,
    lastAttemptAt: new Date().toISOString(),
    ...state
  });
}

export function recordNotionExportFailure(db, state) {
  db.prepare(`
    INSERT INTO notion_export_state (
      database_id,
      project_candidate_id,
      notion_page_id,
      content_hash,
      last_success_at,
      last_attempt_at,
      last_error,
      failure_count
    )
    VALUES (
      @databaseId,
      @projectCandidateId,
      @notionPageId,
      NULL,
      NULL,
      @lastAttemptAt,
      @lastError,
      1
    )
    ON CONFLICT(database_id, project_candidate_id) DO UPDATE SET
      notion_page_id = COALESCE(excluded.notion_page_id, notion_export_state.notion_page_id),
      last_attempt_at = excluded.last_attempt_at,
      last_error = excluded.last_error,
      failure_count = notion_export_state.failure_count + 1
  `).run({
    notionPageId: null,
    lastAttemptAt: new Date().toISOString(),
    ...state
  });
}
