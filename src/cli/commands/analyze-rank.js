import { scoreAnalysisUnits } from "../../analysis/ranking/score-units.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import {
  loadAnalysisUnitsForRanking,
  saveAnalysisUnitScores
} from "../../db/analysis-unit-ranking-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "analyze:rank" });

export async function runAnalyzeRank() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const units = loadAnalysisUnitsForRanking(db);
    const scores = scoreAnalysisUnits(units);
    const result = saveAnalysisUnitScores(db, scores);

    logger.info(
      `ranked ${result.unitsRanked} analysis units; ` +
        `${result.eligibleUnits} marked eligible for extraction`
    );
  } finally {
    db.close();
  }
}
