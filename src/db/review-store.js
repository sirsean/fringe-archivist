function buildStatusFilter(status) {
  if (status === "all") {
    return {
      whereClause: "",
      parameters: []
    };
  }

  if (status === "reviewed") {
    return {
      whereClause: "WHERE status IN (?, ?)",
      parameters: ["approved", "rejected"]
    };
  }

  return {
    whereClause: "WHERE status = ?",
    parameters: [status]
  };
}

export function countProjectCandidates(db, options = {}) {
  const status = options.status ?? "pending";
  const { whereClause, parameters } = buildStatusFilter(status);

  return db.prepare(`SELECT count(*) AS count FROM project_candidates ${whereClause}`).get(...parameters).count;
}

export function listProjectCandidates(db, options = {}) {
  const status = options.status ?? "pending";
  const limit = Number.isInteger(options.limit) ? options.limit : null;
  const offset = Number.isInteger(options.offset) ? options.offset : 0;
  const { whereClause, parameters } = buildStatusFilter(status);
  const limitClause = limit === null ? "" : "LIMIT ? OFFSET ?";

  return db
    .prepare(`
      SELECT
        id,
        canonical_name AS canonicalName,
        confidence,
        status,
        first_seen_at AS firstSeenAt,
        last_seen_at AS lastSeenAt,
        categories_json AS categoriesJson,
        people_json AS peopleJson,
        review_notes AS reviewNotes,
        reviewed_at AS reviewedAt
      FROM project_candidates
      ${whereClause}
      ORDER BY confidence DESC, first_seen_at, id
      ${limitClause}
    `)
    .all(...parameters, ...(limit === null ? [] : [limit, offset]))
    .map((row) => ({
      ...row,
      categories: row.categoriesJson ? JSON.parse(row.categoriesJson) : [],
      people: row.peopleJson ? JSON.parse(row.peopleJson) : []
    }));
}

export function updateProjectCandidateStatus(db, projectId, status, reviewNotes = null) {
  const result = db
    .prepare(`
      UPDATE project_candidates
      SET
        status = ?,
        review_notes = ?,
        reviewed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(status, reviewNotes, projectId);

  return {
    updated: result.changes > 0
  };
}
