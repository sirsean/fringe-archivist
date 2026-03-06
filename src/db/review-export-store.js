function parseJson(text, fallback) {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch {
    return fallback;
  }
}

function loadEvidenceRows(db, candidateId) {
  return db
    .prepare(`
      SELECT
        project_evidence.message_id AS messageId,
        project_evidence.excerpt AS excerpt,
        project_evidence.rationale AS rationale,
        messages.timestamp AS timestamp,
        channels.name AS channelName,
        threads.name AS threadName
      FROM project_evidence
      INNER JOIN messages ON messages.id = project_evidence.message_id
      INNER JOIN channels ON channels.id = messages.channel_id
      LEFT JOIN threads ON threads.id = messages.thread_id
      WHERE project_evidence.project_candidate_id = ?
      ORDER BY messages.timestamp, project_evidence.message_id
    `)
    .all(candidateId);
}

function loadProjectLinks(db, candidateId) {
  return db
    .prepare(`
      SELECT
        url,
        role
      FROM project_links
      WHERE project_candidate_id = ?
      ORDER BY url
    `)
    .all(candidateId);
}

function loadSourceUnits(db, unitIds) {
  if (unitIds.length === 0) {
    return [];
  }

  return db
    .prepare(`
      SELECT
        analysis_units.id AS id,
        analysis_units.unit_type AS unitType,
        analysis_units.start_time AS startTime,
        analysis_units.end_time AS endTime,
        channels.name AS channelName,
        threads.name AS threadName
      FROM analysis_units
      INNER JOIN channels ON channels.id = analysis_units.channel_id
      LEFT JOIN threads ON threads.id = analysis_units.thread_id
      WHERE analysis_units.id IN (${unitIds.map(() => "?").join(", ")})
      ORDER BY analysis_units.start_time, analysis_units.id
    `)
    .all(...unitIds);
}

export function loadProjectsForExport(db, options = {}) {
  const statuses =
    options.mode === "approved-only"
      ? ["approved"]
      : options.mode === "reviewed-only"
        ? ["approved", "rejected"]
        : null;

  const whereClause = statuses ? `WHERE status IN (${statuses.map(() => "?").join(", ")})` : "";
  const rows = db
    .prepare(`
      SELECT
        id,
        canonical_name AS canonicalName,
        summary,
        first_seen_at AS firstSeenAt,
        last_seen_at AS lastSeenAt,
        confidence,
        status,
        source_unit_ids_json AS sourceUnitIdsJson,
        alternate_names_json AS alternateNamesJson,
        categories_json AS categoriesJson,
        people_json AS peopleJson,
        timeline_events_json AS timelineEventsJson,
        notes,
        review_notes AS reviewNotes,
        reviewed_at AS reviewedAt
      FROM project_candidates
      ${whereClause}
      ORDER BY confidence DESC, first_seen_at, id
    `)
    .all(...(statuses ?? []));

  return rows.map((row) => {
    const sourceUnitIds = parseJson(row.sourceUnitIdsJson, []);

    return {
      ...row,
      sourceUnitIds,
      alternateNames: parseJson(row.alternateNamesJson, []),
      categories: parseJson(row.categoriesJson, []),
      people: parseJson(row.peopleJson, []),
      timelineEvents: parseJson(row.timelineEventsJson, []),
      reviewNotes: row.reviewNotes ?? null,
      reviewedAt: row.reviewedAt ?? null,
      evidence: loadEvidenceRows(db, row.id),
      links: loadProjectLinks(db, row.id),
      sourceUnits: loadSourceUnits(db, sourceUnitIds)
    };
  });
}
