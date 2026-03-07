import { createExtractionProvider } from "../../analysis/extraction/provider.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import {
  loadEligibleUnitsForExtraction,
  markExtractionError,
  persistExtractionResult
} from "../../db/extraction-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";
import { createProgressHeartbeat } from "../../shared/progress.js";

const logger = createLogger({ name: "analyze:extract" });
const EXTRACTION_HEARTBEAT_COUNT = 5;
const EXTRACTION_HEARTBEAT_MS = 30_000;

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
    let errorCount = 0;
    let processedCount = 0;
    const heartbeat = createProgressHeartbeat(logger, {
      everyCount: EXTRACTION_HEARTBEAT_COUNT,
      everyMs: EXTRACTION_HEARTBEAT_MS
    });

    for (const unit of units) {
      try {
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
      } catch (error) {
        markExtractionError(db, unit.id);
        errorCount += 1;
        logger.warn(
          `failed to extract ${unit.id} with ${provider.name}: ` +
            (error instanceof Error ? error.message : String(error))
        );
      }

      processedCount += 1;
      heartbeat.maybeLog(
        processedCount,
        () =>
          `batch progress ${processedCount}/${units.length} with ${provider.name}; ` +
          `${extractedCount} extracted, ${skippedCount} skipped, ${errorCount} errors`
      );
    }

    logger.info(
      `processed ${units.length} eligible units with ${provider.name}; ` +
        `${extractedCount} candidates extracted, ${skippedCount} skipped, ${errorCount} errors`
    );
  } finally {
    db.close();
  }
}
