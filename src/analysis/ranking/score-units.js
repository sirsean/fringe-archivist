function computeHeuristicScore(unit) {
  const artifactSignals = unit.linkCount + unit.attachmentCount + (unit.hasEmbeds ? 1 : 0);
  let score = 0;

  if (unit.unitType === "thread") {
    score += 3;
  }

  score += Math.min(unit.linkCount, 3) * 2;
  score += Math.min(unit.attachmentCount, 3) * 2;
  score += unit.hasEmbeds ? 2 : 0;
  score += Math.min(unit.reactionScore, 12) / 3;
  score += unit.daysSpanned > 1 ? 3 : 0;
  score += unit.authorCount >= 2 ? 2 : 0;
  score += unit.authorCount >= 4 ? 1 : 0;
  score += Math.min(unit.keywordHits, 6);
  score += Math.min(unit.interestingAttachmentCount ?? 0, 3) * 2.5;

  score -= Math.min(unit.negativeKeywordHits, 6) * 1.25;

  if (unit.botMessageCount >= Math.ceil(unit.messageCount * 0.6) && unit.messageCount >= 3) {
    score -= 3;
  }

  if (artifactSignals === 0 && unit.authorCount <= 1 && unit.keywordHits === 0) {
    score -= 2;
  }

  return Math.round(score * 100) / 100;
}

function computeEligibility(unit, heuristicScore) {
  const artifactSignals = unit.linkCount + unit.attachmentCount + (unit.hasEmbeds ? 1 : 0);

  if (heuristicScore < 4.5) {
    return false;
  }

  if (unit.botMessageCount >= Math.ceil(unit.messageCount * 0.75) && unit.messageCount >= 4) {
    return false;
  }

  return (
    artifactSignals > 0 ||
    (unit.interestingAttachmentCount ?? 0) > 0 ||
    unit.keywordHits >= 2 ||
    (unit.unitType === "thread" && unit.authorCount >= 2) ||
    unit.daysSpanned > 1
  );
}

export function scoreAnalysisUnits(units) {
  return units.map((unit) => {
    const heuristicScore = computeHeuristicScore(unit);

    return {
      id: unit.id,
      heuristicScore,
      eligibleForExtraction: computeEligibility(unit, heuristicScore)
    };
  });
}
