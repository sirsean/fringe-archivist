import { ensureDatabaseDirectory, resolveDatabasePath } from "../../db/paths.js";
import { createLogger } from "../../shared/logger.js";
import { loadConfig } from "../../config/index.js";

const logger = createLogger({ name: "doctor" });

export async function runDoctor() {
  const result = loadConfig({
    strict: false,
    require: [
      "discordBotToken",
      "discordGuildId",
      "databaseUrl",
      "modelProvider",
      "embeddingModel",
      "extractionModel"
    ]
  });
  const errors = [...result.errors];

  if (result.config?.databaseUrl) {
    try {
      const databasePath = resolveDatabasePath(result.config.databaseUrl);
      ensureDatabaseDirectory(databasePath);
      logger.info(`database path: ${databasePath}`);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (errors.length > 0) {
    logger.error("doctor found issues:");
    for (const error of errors) {
      logger.error(`- ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  logger.info("doctor checks passed");
}
