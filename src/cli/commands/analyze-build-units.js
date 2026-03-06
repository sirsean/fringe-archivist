import { loadConfig } from "../../config/index.js";
import { buildAnalysisUnits } from "../../analysis/units/build-units.js";
import { openDatabase } from "../../db/connection.js";
import { replaceAnalysisUnits } from "../../db/analysis-unit-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "analyze:build-units" });

export async function runAnalyzeBuildUnits() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const units = buildAnalysisUnits(db);
    const result = replaceAnalysisUnits(db, units);

    logger.info(`built ${result.unitsWritten} analysis units`);
  } finally {
    db.close();
  }
}
