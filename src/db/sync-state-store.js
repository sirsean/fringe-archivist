export function getSyncState(db, scopeType, scopeId) {
  return (
    db
      .prepare(`
        SELECT
          scope_type AS scopeType,
          scope_id AS scopeId,
          oldest_message_fetched AS oldestMessageFetched,
          newest_message_fetched AS newestMessageFetched,
          last_success_at AS lastSuccessAt,
          status
        FROM sync_state
        WHERE scope_type = ? AND scope_id = ?
      `)
      .get(scopeType, scopeId) ?? null
  );
}

export function upsertSyncState(db, state) {
  db.prepare(`
    INSERT INTO sync_state (
      scope_type,
      scope_id,
      oldest_message_fetched,
      newest_message_fetched,
      last_success_at,
      status
    )
    VALUES (
      @scopeType,
      @scopeId,
      @oldestMessageFetched,
      @newestMessageFetched,
      @lastSuccessAt,
      @status
    )
    ON CONFLICT(scope_type, scope_id) DO UPDATE SET
      oldest_message_fetched = excluded.oldest_message_fetched,
      newest_message_fetched = excluded.newest_message_fetched,
      last_success_at = excluded.last_success_at,
      status = excluded.status
  `).run({
    oldestMessageFetched: null,
    newestMessageFetched: null,
    lastSuccessAt: null,
    ...state
  });
}
