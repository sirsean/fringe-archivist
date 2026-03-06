import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { listProjectCandidates } from "../../db/review-store.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "review:list" });

export async function runReviewList() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const projects = listProjectCandidates(db, { status: "pending" });

    if (projects.length === 0) {
      logger.info("no pending project candidates");
      return;
    }

    for (const project of projects) {
      logger.info(
        `${project.id} | ${project.canonicalName} | confidence=${project.confidence} | ` +
          `categories=${project.categories.join(",") || "none"} | people=${project.people.join(",") || "none"}`
      );
    }
  } finally {
    db.close();
  }
}
