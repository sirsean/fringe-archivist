export function loadAnalysisUnitsForRanking(db) {
  return db
    .prepare(`
      SELECT
        id,
        unit_type AS unitType,
        message_count AS messageCount,
        author_count AS authorCount,
        link_count AS linkCount,
        attachment_count AS attachmentCount,
        reaction_score AS reactionScore,
        days_spanned AS daysSpanned,
        has_embeds AS hasEmbeds,
        bot_message_count AS botMessageCount,
        keyword_hits AS keywordHits,
        negative_keyword_hits AS negativeKeywordHits,
        interesting_attachment_count AS interestingAttachmentCount
      FROM analysis_units
      ORDER BY start_time, id
    `)
    .all()
    .map((row) => ({
      ...row,
      hasEmbeds: Boolean(row.hasEmbeds)
    }));
}

export function saveAnalysisUnitScores(db, scores) {
  const save = db.transaction(() => {
    const statement = db.prepare(`
      UPDATE analysis_units
      SET
        heuristic_score = @heuristicScore,
        eligible_for_extraction = @eligibleForExtraction
      WHERE id = @id
    `);

    for (const score of scores) {
      statement.run({
        ...score,
        eligibleForExtraction: score.eligibleForExtraction ? 1 : 0
      });
    }
  });

  save();

  return {
    unitsRanked: scores.length,
    eligibleUnits: scores.filter((score) => score.eligibleForExtraction).length
  };
}
