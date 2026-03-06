import path from "node:path";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { loadProjectsForExport } from "../../db/review-export-store.js";
import { writeReviewArtifacts } from "../../export/markdown/write-review-artifacts.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "export:markdown" });

export async function runExportMarkdown() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const projects = loadProjectsForExport(db);
    const outputDir = path.resolve("var/review");
    const result = writeReviewArtifacts(projects, outputDir);

    logger.info(`wrote ${result.projectsWritten} projects to ${result.outputDir}`);
  } finally {
    db.close();
  }
}
