import { createExtractionProvider } from "../../analysis/extraction/provider.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { loadEligibleUnitsForExtraction, persistExtractionResult } from "../../db/extraction-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "analyze:extract" });

export async function runAnalyzeExtract() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const provider = createExtractionProvider(config, { logger });
  const db = openDatabase(config.databaseUrl);

  try {
    const units = loadEligibleUnitsForExtraction(db);
    let extractedCount = 0;
    let skippedCount = 0;

    for (const unit of units) {
      const extractedProject = await provider.extract(unit);
      const result = persistExtractionResult(db, unit, extractedProject, {
        providerName: provider.name,
        model: provider.model ?? provider.name,
        promptVersion: provider.promptVersion ?? null,
        ranAt: new Date().toISOString()
      });

      if (result.status === "extracted") {
        extractedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    logger.info(
      `processed ${units.length} eligible units with ${provider.name}; ` +
        `${extractedCount} candidates extracted, ${skippedCount} skipped`
    );
  } finally {
    db.close();
  }
}
