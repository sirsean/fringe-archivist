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
        author_count,
        link_count,
        attachment_count,
        reaction_score,
        days_spanned,
        has_embeds,
        bot_message_count,
        keyword_hits,
        negative_keyword_hits,
        interesting_attachment_count,
        interesting_attachment_labels_json,
        top_terms_json,
        representative_message_ids_json,
        eligible_for_extraction,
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
        @authorCount,
        @linkCount,
        @attachmentCount,
        @reactionScore,
        @daysSpanned,
        @hasEmbeds,
        @botMessageCount,
        @keywordHits,
        @negativeKeywordHits,
        @interestingAttachmentCount,
        @interestingAttachmentLabelsJson,
        @topTermsJson,
        @representativeMessageIdsJson,
        0,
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
        author_count = excluded.author_count,
        link_count = excluded.link_count,
        attachment_count = excluded.attachment_count,
        reaction_score = excluded.reaction_score,
        days_spanned = excluded.days_spanned,
        has_embeds = excluded.has_embeds,
        bot_message_count = excluded.bot_message_count,
        keyword_hits = excluded.keyword_hits,
        negative_keyword_hits = excluded.negative_keyword_hits,
        interesting_attachment_count = excluded.interesting_attachment_count,
        interesting_attachment_labels_json = excluded.interesting_attachment_labels_json,
        top_terms_json = excluded.top_terms_json,
        representative_message_ids_json = excluded.representative_message_ids_json,
        eligible_for_extraction = 0,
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
      upsertStatement.run({
        ...unit,
        hasEmbeds: unit.hasEmbeds ? 1 : 0
      });
    }

    deleteStaleStatement.run(...units.map((unit) => unit.id));
  });

  replace();

  return {
    unitsWritten: units.length
  };
}
