export function listProjectCandidates(db, options = {}) {
  const status = options.status ?? "pending";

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
        people_json AS peopleJson
      FROM project_candidates
      WHERE status = ?
      ORDER BY confidence DESC, first_seen_at, id
    `)
    .all(status)
    .map((row) => ({
      ...row,
      categories: row.categoriesJson ? JSON.parse(row.categoriesJson) : [],
      people: row.peopleJson ? JSON.parse(row.peopleJson) : []
    }));
}

export function updateProjectCandidateStatus(db, projectId, status) {
  const result = db
    .prepare(`
      UPDATE project_candidates
      SET status = ?
      WHERE id = ?
    `)
    .run(status, projectId);

  return {
    updated: result.changes > 0
  };
}
