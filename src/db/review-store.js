export function listProjectCandidates(db, options = {}) {
  const status = options.status ?? "pending";
  const whereClause = status === "all" ? "" : "WHERE status = ?";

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
    `)
    .all(...(status === "all" ? [] : [status]))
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
