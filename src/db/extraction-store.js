function parseJson(text, fallback) {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}

function loadUnitMessages(db, unit) {
  const whereClause = unit.threadId
    ? "messages.thread_id = @threadId"
    : "messages.channel_id = @channelId AND messages.thread_id IS NULL AND messages.timestamp >= @startTime AND messages.timestamp <= @endTime";

  return db
    .prepare(`
      SELECT
        messages.id AS id,
        messages.timestamp AS timestamp,
        messages.content_normalized AS contentNormalized,
        messages.reaction_count AS reactionCount,
        messages.attachment_count AS attachmentCount,
        messages.link_count AS linkCount,
        messages.has_embed AS hasEmbed,
        COALESCE(authors.global_name, authors.username) AS authorName,
        COALESCE(authors.bot, 0) AS authorBot
      FROM messages
      LEFT JOIN authors ON authors.id = messages.author_id
      WHERE ${whereClause}
      ORDER BY messages.timestamp, messages.id
    `)
    .all(unit)
    .map((row) => ({
      ...row,
      hasEmbed: Boolean(row.hasEmbed),
      authorBot: Boolean(row.authorBot)
    }));
}

function loadUnitLinks(db, unit) {
  const whereClause = unit.threadId
    ? "messages.thread_id = @threadId"
    : "messages.channel_id = @channelId AND messages.thread_id IS NULL AND messages.timestamp >= @startTime AND messages.timestamp <= @endTime";

  return db
    .prepare(`
      SELECT DISTINCT
        message_links.url AS url,
        message_links.domain AS domain
      FROM message_links
      INNER JOIN messages ON messages.id = message_links.message_id
      WHERE ${whereClause}
      ORDER BY message_links.url
    `)
    .all(unit);
}

function loadUnitInterestingAttachments(db, unit) {
  const whereClause = unit.threadId
    ? "messages.thread_id = @threadId"
    : "messages.channel_id = @channelId AND messages.thread_id IS NULL AND messages.timestamp >= @startTime AND messages.timestamp <= @endTime";

  return db
    .prepare(`
      SELECT
        attachment_vision_scores.message_id AS messageId,
        attachment_vision_scores.attachment_id AS attachmentId,
        message_attachments.filename AS filename,
        message_attachments.url AS sourceUrl,
        attachment_blobs.storage_path AS storagePath,
        attachment_vision_scores.artifact_type AS artifactType,
        attachment_vision_scores.interesting_score AS interestingScore,
        attachment_vision_scores.summary AS summary,
        attachment_vision_scores.labels_json AS labelsJson,
        attachment_vision_scores.rationale AS rationale
      FROM attachment_vision_scores
      INNER JOIN messages ON messages.id = attachment_vision_scores.message_id
      INNER JOIN message_attachments
        ON message_attachments.message_id = attachment_vision_scores.message_id
        AND message_attachments.attachment_id = attachment_vision_scores.attachment_id
      LEFT JOIN attachment_blobs
        ON attachment_blobs.message_id = attachment_vision_scores.message_id
        AND attachment_blobs.attachment_id = attachment_vision_scores.attachment_id
      WHERE ${whereClause}
        AND attachment_vision_scores.status = 'scored'
        AND attachment_vision_scores.interesting = 1
      ORDER BY attachment_vision_scores.interesting_score DESC, attachment_vision_scores.message_id, attachment_vision_scores.attachment_id
      LIMIT 8
    `)
    .all(unit)
    .map((row) => ({
      ...row,
      labels: parseJson(row.labelsJson, [])
    }));
}

export function loadEligibleUnitsForExtraction(db, options = {}) {
  const limit = options.limit ?? 25;

  const units = db
    .prepare(`
      SELECT
        analysis_units.id AS id,
        analysis_units.unit_type AS unitType,
        analysis_units.channel_id AS channelId,
        analysis_units.thread_id AS threadId,
        analysis_units.start_time AS startTime,
        analysis_units.end_time AS endTime,
        analysis_units.message_count AS messageCount,
        analysis_units.author_count AS authorCount,
        analysis_units.link_count AS linkCount,
        analysis_units.attachment_count AS attachmentCount,
        analysis_units.reaction_score AS reactionScore,
        analysis_units.days_spanned AS daysSpanned,
        analysis_units.has_embeds AS hasEmbeds,
        analysis_units.bot_message_count AS botMessageCount,
        analysis_units.keyword_hits AS keywordHits,
        analysis_units.negative_keyword_hits AS negativeKeywordHits,
        analysis_units.interesting_attachment_count AS interestingAttachmentCount,
        analysis_units.interesting_attachment_labels_json AS interestingAttachmentLabelsJson,
        analysis_units.top_terms_json AS topTermsJson,
        analysis_units.representative_message_ids_json AS representativeMessageIdsJson,
        analysis_units.heuristic_score AS heuristicScore,
        analysis_units.eligible_for_extraction AS eligibleForExtraction,
        channels.name AS channelName,
        threads.name AS threadName
      FROM analysis_units
      INNER JOIN channels ON channels.id = analysis_units.channel_id
      LEFT JOIN threads ON threads.id = analysis_units.thread_id
      WHERE analysis_units.eligible_for_extraction = 1
        AND analysis_units.extraction_status = 'pending'
      ORDER BY analysis_units.heuristic_score DESC, analysis_units.start_time
      LIMIT ?
    `)
    .all(limit)
    .map((row) => ({
      ...row,
      hasEmbeds: Boolean(row.hasEmbeds),
      eligibleForExtraction: Boolean(row.eligibleForExtraction),
      interestingAttachmentLabels: parseJson(row.interestingAttachmentLabelsJson, []),
      topTerms: parseJson(row.topTermsJson, []),
      representativeMessageIds: parseJson(row.representativeMessageIdsJson, [])
    }));

  return units.map((unit) => {
    const messages = loadUnitMessages(db, unit);
    const representativeMessageIdSet = new Set(unit.representativeMessageIds);

    return {
      ...unit,
      links: loadUnitLinks(db, unit),
      interestingAttachments: loadUnitInterestingAttachments(db, unit),
      messages,
      representativeMessages: messages.filter((message) => representativeMessageIdSet.has(message.id)),
      people: [...new Set(messages.filter((message) => !message.authorBot).map((message) => message.authorName).filter(Boolean))]
    };
  });
}

function upsertProjectCandidate(db, candidate) {
  db.prepare(`
    INSERT INTO project_candidates (
      id,
      canonical_name,
      summary,
      first_seen_at,
      last_seen_at,
      confidence,
      status,
      source_unit_ids_json,
      alternate_names_json,
      categories_json,
      people_json,
      timeline_events_json,
      notes,
      extraction_provider,
      extraction_model,
      extraction_prompt_version,
      extraction_ran_at
    )
    VALUES (
      @id,
      @canonicalName,
      @summary,
      @firstSeenAt,
      @lastSeenAt,
      @confidence,
      @status,
      @sourceUnitIdsJson,
      @alternateNamesJson,
      @categoriesJson,
      @peopleJson,
      @timelineEventsJson,
      @notes,
      @extractionProvider,
      @extractionModel,
      @extractionPromptVersion,
      @extractionRanAt
    )
    ON CONFLICT(id) DO UPDATE SET
      canonical_name = excluded.canonical_name,
      summary = excluded.summary,
      first_seen_at = excluded.first_seen_at,
      last_seen_at = excluded.last_seen_at,
      confidence = excluded.confidence,
      source_unit_ids_json = excluded.source_unit_ids_json,
      alternate_names_json = excluded.alternate_names_json,
      categories_json = excluded.categories_json,
      people_json = excluded.people_json,
      timeline_events_json = excluded.timeline_events_json,
      notes = excluded.notes,
      extraction_provider = excluded.extraction_provider,
      extraction_model = excluded.extraction_model,
      extraction_prompt_version = excluded.extraction_prompt_version,
      extraction_ran_at = excluded.extraction_ran_at
  `).run(candidate);
}

function replaceProjectEvidence(db, candidateId, evidenceRows) {
  db.prepare("DELETE FROM project_evidence WHERE project_candidate_id = ?").run(candidateId);

  const statement = db.prepare(`
    INSERT INTO project_evidence (project_candidate_id, message_id, excerpt, rationale)
    VALUES (@projectCandidateId, @messageId, @excerpt, @rationale)
    ON CONFLICT(project_candidate_id, message_id) DO UPDATE SET
      excerpt = excluded.excerpt,
      rationale = excluded.rationale
  `);

  for (const row of evidenceRows) {
    statement.run(row);
  }
}

function replaceProjectLinks(db, candidateId, links) {
  db.prepare("DELETE FROM project_links WHERE project_candidate_id = ?").run(candidateId);

  const statement = db.prepare(`
    INSERT INTO project_links (project_candidate_id, url, role)
    VALUES (@projectCandidateId, @url, @role)
    ON CONFLICT(project_candidate_id, url) DO UPDATE SET
      role = excluded.role
  `);

  for (const link of links) {
    statement.run(link);
  }
}

function deletePendingCandidate(db, candidateId) {
  db.prepare("DELETE FROM project_candidates WHERE id = ? AND status = 'pending'").run(candidateId);
}

function setUnitExtractionStatus(db, unitId, status) {
  db.prepare(`
    UPDATE analysis_units
    SET extraction_status = ?
    WHERE id = ?
  `).run(status, unitId);
}

export function markExtractionError(db, unitId) {
  setUnitExtractionStatus(db, unitId, "extraction_error");
}

export function persistExtractionResult(db, unit, extractedProject, metadata = {}) {
  const candidateId = `candidate:${unit.id}`;

  const persist = db.transaction(() => {
    if (!extractedProject.isProject) {
      deletePendingCandidate(db, candidateId);
      setUnitExtractionStatus(db, unit.id, "not_project");
      return {
        candidateId: null,
        status: "not_project"
      };
    }

    const evidenceById = new Map(unit.messages.map((message) => [message.id, message]));
    const evidenceRows = extractedProject.evidenceMessageIds
      .map((messageId) => {
        const message = evidenceById.get(messageId);

        if (!message) {
          return null;
        }

        return {
          projectCandidateId: candidateId,
          messageId,
          excerpt: message.contentNormalized.slice(0, 300),
          rationale: "Representative evidence selected during extraction"
        };
      })
      .filter(Boolean);

    upsertProjectCandidate(db, {
      id: candidateId,
      canonicalName: extractedProject.projectName,
      summary: extractedProject.summary,
      firstSeenAt: unit.startTime,
      lastSeenAt: unit.endTime,
      confidence: extractedProject.confidence,
      status: "pending",
      sourceUnitIdsJson: JSON.stringify([unit.id]),
      alternateNamesJson: JSON.stringify(extractedProject.alternateNames),
      categoriesJson: JSON.stringify(extractedProject.categories),
      peopleJson: JSON.stringify(extractedProject.people),
      timelineEventsJson: JSON.stringify(extractedProject.timelineEvents),
      notes: extractedProject.notes,
      extractionProvider: metadata.providerName ?? null,
      extractionModel: metadata.model ?? null,
      extractionPromptVersion: metadata.promptVersion ?? null,
      extractionRanAt: metadata.ranAt ?? new Date().toISOString()
    });

    replaceProjectEvidence(db, candidateId, evidenceRows);
    replaceProjectLinks(
      db,
      candidateId,
      extractedProject.artifacts.map((artifact) => ({
        projectCandidateId: candidateId,
        url: artifact.url,
        role: artifact.type
      }))
    );
    setUnitExtractionStatus(db, unit.id, "extracted");

    return {
      candidateId,
      status: "extracted"
    };
  });

  return persist();
}
