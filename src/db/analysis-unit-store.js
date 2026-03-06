export function replaceAnalysisUnits(db, units) {
  const replace = db.transaction(() => {
    const upsertStatement = db.prepare(`
      INSERT INTO analysis_units (
        id,
        unit_type,
        channel_id,
        thread_id,
        start_message_id,
        end_message_id,
        start_time,
        end_time,
        message_count,
        heuristic_score,
        embedding_status,
        extraction_status
      )
      VALUES (
        @id,
        @unitType,
        @channelId,
        @threadId,
        @startMessageId,
        @endMessageId,
        @startTime,
        @endTime,
        @messageCount,
        0,
        'pending',
        'pending'
      )
      ON CONFLICT(id) DO UPDATE SET
        unit_type = excluded.unit_type,
        channel_id = excluded.channel_id,
        thread_id = excluded.thread_id,
        start_message_id = excluded.start_message_id,
        end_message_id = excluded.end_message_id,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        message_count = excluded.message_count,
        heuristic_score = 0,
        embedding_status = 'pending',
        extraction_status = 'pending'
    `);

    if (units.length === 0) {
      db.prepare("DELETE FROM analysis_units").run();
      return;
    }

    const deleteStaleStatement = db.prepare(`
      DELETE FROM analysis_units
      WHERE id NOT IN (${units.map(() => "?").join(", ")})
    `);

    for (const unit of units) {
      upsertStatement.run(unit);
    }

    deleteStaleStatement.run(...units.map((unit) => unit.id));
  });

  replace();

  return {
    unitsWritten: units.length
  };
}
