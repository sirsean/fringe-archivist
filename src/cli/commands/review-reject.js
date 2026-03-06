import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { updateProjectCandidateStatus } from "../../db/review-store.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "review:reject" });

export async function runReviewReject(options) {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const result = updateProjectCandidateStatus(db, options.project, "rejected", options.note ?? null);

    if (!result.updated) {
      throw new Error(`Project candidate ${options.project} was not found`);
    }

    logger.info(`rejected ${options.project}${options.note ? ` with note: ${options.note}` : ""}`);
  } finally {
    db.close();
  }
}
