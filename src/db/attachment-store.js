function imageAttachmentPredicate(alias = "message_attachments") {
  return `(
    LOWER(COALESCE(${alias}.content_type, '')) LIKE 'image/%'
    OR LOWER(${alias}.filename) LIKE '%.png'
    OR LOWER(${alias}.filename) LIKE '%.jpg'
    OR LOWER(${alias}.filename) LIKE '%.jpeg'
    OR LOWER(${alias}.filename) LIKE '%.gif'
    OR LOWER(${alias}.filename) LIKE '%.webp'
    OR LOWER(${alias}.filename) LIKE '%.bmp'
  )`;
}

function parseJson(text, fallback) {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}

export function loadPendingImageAttachmentsForFetch(db, options = {}) {
  const limit = options.limit ?? 100;
  const channelClause = options.channelId ? "AND messages.channel_id = @channelId" : "";

  return db
    .prepare(`
      SELECT
        message_attachments.message_id AS messageId,
        message_attachments.attachment_id AS attachmentId,
        message_attachments.filename AS filename,
        message_attachments.content_type AS contentType,
        message_attachments.url AS url,
        messages.channel_id AS channelId,
        messages.thread_id AS threadId,
        messages.timestamp AS messageTimestamp,
        channels.name AS channelName,
        threads.name AS threadName
      FROM message_attachments
      INNER JOIN messages ON messages.id = message_attachments.message_id
      INNER JOIN channels ON channels.id = messages.channel_id
      LEFT JOIN threads ON threads.id = messages.thread_id
      LEFT JOIN attachment_blobs
        ON attachment_blobs.message_id = message_attachments.message_id
        AND attachment_blobs.attachment_id = message_attachments.attachment_id
      WHERE ${imageAttachmentPredicate("message_attachments")}
        AND (
          attachment_blobs.fetch_status IS NULL
          OR attachment_blobs.fetch_status IN ('pending', 'download_error')
        )
        ${channelClause}
      ORDER BY messages.timestamp, message_attachments.message_id, message_attachments.attachment_id
      LIMIT @limit
    `)
    .all({
      channelId: options.channelId,
      limit
    });
}

export function saveAttachmentFetchResult(db, attachment, result) {
  db.prepare(`
    INSERT INTO attachment_blobs (
      message_id,
      attachment_id,
      source_url,
      content_type,
      storage_path,
      sha256,
      byte_size,
      fetched_at,
      fetch_status,
      last_error
    )
    VALUES (
      @messageId,
      @attachmentId,
      @sourceUrl,
      @contentType,
      @storagePath,
      @sha256,
      @byteSize,
      @fetchedAt,
      @fetchStatus,
      @lastError
    )
    ON CONFLICT(message_id, attachment_id) DO UPDATE SET
      source_url = excluded.source_url,
      content_type = excluded.content_type,
      storage_path = excluded.storage_path,
      sha256 = excluded.sha256,
      byte_size = excluded.byte_size,
      fetched_at = excluded.fetched_at,
      fetch_status = excluded.fetch_status,
      last_error = excluded.last_error
  `).run({
    messageId: attachment.messageId,
    attachmentId: attachment.attachmentId,
    sourceUrl: attachment.url,
    contentType: result.contentType ?? attachment.contentType ?? null,
    storagePath: result.storagePath ?? null,
    sha256: result.sha256 ?? null,
    byteSize: result.byteSize ?? null,
    fetchedAt: result.fetchedAt ?? null,
    fetchStatus: result.fetchStatus,
    lastError: result.lastError ?? null
  });
}

export function loadPendingDownloadedImagesForScoring(db, config, options = {}) {
  const limit = options.limit ?? 25;
  const channelClause = options.channelId ? "AND messages.channel_id = @channelId" : "";

  return db
    .prepare(`
      SELECT
        message_attachments.message_id AS messageId,
        message_attachments.attachment_id AS attachmentId,
        message_attachments.filename AS filename,
        message_attachments.content_type AS attachmentContentType,
        message_attachments.url AS sourceUrl,
        attachment_blobs.content_type AS blobContentType,
        attachment_blobs.storage_path AS storagePath,
        attachment_blobs.byte_size AS byteSize,
        attachment_blobs.sha256 AS sha256,
        messages.channel_id AS channelId,
        messages.thread_id AS threadId,
        messages.timestamp AS messageTimestamp,
        messages.content_normalized AS messageContentNormalized,
        channels.name AS channelName,
        threads.name AS threadName
      FROM message_attachments
      INNER JOIN attachment_blobs
        ON attachment_blobs.message_id = message_attachments.message_id
        AND attachment_blobs.attachment_id = message_attachments.attachment_id
      INNER JOIN messages ON messages.id = message_attachments.message_id
      INNER JOIN channels ON channels.id = messages.channel_id
      LEFT JOIN threads ON threads.id = messages.thread_id
      LEFT JOIN attachment_vision_scores
        ON attachment_vision_scores.message_id = message_attachments.message_id
        AND attachment_vision_scores.attachment_id = message_attachments.attachment_id
      WHERE ${imageAttachmentPredicate("message_attachments")}
        AND attachment_blobs.fetch_status = 'downloaded'
        AND (
          attachment_vision_scores.status IS NULL
          OR attachment_vision_scores.status = 'pending'
        )
        AND attachment_blobs.byte_size <= @maxImageBytes
        ${channelClause}
      ORDER BY messages.timestamp, message_attachments.message_id, message_attachments.attachment_id
      LIMIT @limit
    `)
    .all({
      channelId: options.channelId,
      limit,
      maxImageBytes: config.visionMaxImageBytes
    });
}

export function saveAttachmentVisionResult(db, attachment, result, metadata = {}) {
  db.prepare(`
    INSERT INTO attachment_vision_scores (
      message_id,
      attachment_id,
      provider,
      model,
      prompt_version,
      status,
      interesting,
      interesting_score,
      artifact_type,
      summary,
      labels_json,
      rationale,
      analyzed_at,
      response_id,
      usage_input_tokens,
      usage_output_tokens,
      last_error
    )
    VALUES (
      @messageId,
      @attachmentId,
      @provider,
      @model,
      @promptVersion,
      @status,
      @interesting,
      @interestingScore,
      @artifactType,
      @summary,
      @labelsJson,
      @rationale,
      @analyzedAt,
      @responseId,
      @usageInputTokens,
      @usageOutputTokens,
      @lastError
    )
    ON CONFLICT(message_id, attachment_id) DO UPDATE SET
      provider = excluded.provider,
      model = excluded.model,
      prompt_version = excluded.prompt_version,
      status = excluded.status,
      interesting = excluded.interesting,
      interesting_score = excluded.interesting_score,
      artifact_type = excluded.artifact_type,
      summary = excluded.summary,
      labels_json = excluded.labels_json,
      rationale = excluded.rationale,
      analyzed_at = excluded.analyzed_at,
      response_id = excluded.response_id,
      usage_input_tokens = excluded.usage_input_tokens,
      usage_output_tokens = excluded.usage_output_tokens,
      last_error = excluded.last_error
  `).run({
    messageId: attachment.messageId,
    attachmentId: attachment.attachmentId,
    provider: metadata.providerName ?? null,
    model: metadata.model ?? null,
    promptVersion: metadata.promptVersion ?? null,
    status: "scored",
    interesting: result.isInteresting ? 1 : 0,
    interestingScore: result.interestingScore,
    artifactType: result.artifactType ?? null,
    summary: result.summary ?? null,
    labelsJson: JSON.stringify(result.labels ?? []),
    rationale: result.rationale ?? null,
    analyzedAt: metadata.ranAt ?? null,
    responseId: result.responseId ?? null,
    usageInputTokens: result.usage?.inputTokens ?? null,
    usageOutputTokens: result.usage?.outputTokens ?? null,
    lastError: null
  });
}

export function markAttachmentVisionError(db, attachment, error) {
  db.prepare(`
    INSERT INTO attachment_vision_scores (
      message_id,
      attachment_id,
      status,
      interesting,
      interesting_score,
      labels_json,
      last_error
    )
    VALUES (
      @messageId,
      @attachmentId,
      'score_error',
      0,
      0,
      '[]',
      @lastError
    )
    ON CONFLICT(message_id, attachment_id) DO UPDATE SET
      status = excluded.status,
      interesting = excluded.interesting,
      interesting_score = excluded.interesting_score,
      labels_json = excluded.labels_json,
      last_error = excluded.last_error
  `).run({
    messageId: attachment.messageId,
    attachmentId: attachment.attachmentId,
    lastError: error instanceof Error ? error.message : String(error)
  });
}

export function loadAttachmentVisionScores(db, options = {}) {
  const channelClause = options.channelId ? "AND messages.channel_id = @channelId" : "";

  return db
    .prepare(`
      SELECT
        attachment_vision_scores.message_id AS messageId,
        attachment_vision_scores.attachment_id AS attachmentId,
        attachment_vision_scores.provider AS provider,
        attachment_vision_scores.model AS model,
        attachment_vision_scores.prompt_version AS promptVersion,
        attachment_vision_scores.status AS status,
        attachment_vision_scores.interesting AS interesting,
        attachment_vision_scores.interesting_score AS interestingScore,
        attachment_vision_scores.artifact_type AS artifactType,
        attachment_vision_scores.summary AS summary,
        attachment_vision_scores.labels_json AS labelsJson,
        attachment_vision_scores.rationale AS rationale,
        attachment_vision_scores.analyzed_at AS analyzedAt,
        attachment_vision_scores.response_id AS responseId,
        attachment_vision_scores.usage_input_tokens AS usageInputTokens,
        attachment_vision_scores.usage_output_tokens AS usageOutputTokens,
        attachment_vision_scores.last_error AS lastError,
        message_attachments.filename AS filename,
        message_attachments.url AS sourceUrl,
        attachment_blobs.storage_path AS storagePath,
        messages.channel_id AS channelId,
        messages.thread_id AS threadId,
        messages.timestamp AS messageTimestamp,
        messages.content_normalized AS messageContentNormalized,
        channels.name AS channelName,
        threads.name AS threadName
      FROM attachment_vision_scores
      INNER JOIN message_attachments
        ON message_attachments.message_id = attachment_vision_scores.message_id
        AND message_attachments.attachment_id = attachment_vision_scores.attachment_id
      INNER JOIN attachment_blobs
        ON attachment_blobs.message_id = attachment_vision_scores.message_id
        AND attachment_blobs.attachment_id = attachment_vision_scores.attachment_id
      INNER JOIN messages ON messages.id = attachment_vision_scores.message_id
      INNER JOIN channels ON channels.id = messages.channel_id
      LEFT JOIN threads ON threads.id = messages.thread_id
      WHERE 1 = 1
        ${channelClause}
      ORDER BY attachment_vision_scores.analyzed_at, attachment_vision_scores.message_id
    `)
    .all({
      channelId: options.channelId
    })
    .map((row) => ({
      ...row,
      interesting: Boolean(row.interesting),
      labels: parseJson(row.labelsJson, [])
    }));
}
