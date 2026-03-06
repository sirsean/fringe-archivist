import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { loadProjectsForExport } from "../../db/review-export-store.js";
import { buildMergeSuggestions } from "../../export/markdown/review-artifact-data.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "analyze:dedupe" });

export async function runAnalyzeDedupe() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const projects = loadProjectsForExport(db);
    const mergeSuggestions = buildMergeSuggestions(projects);
    const outputDir = path.resolve("var/review");

    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
      path.join(outputDir, "merge_suggestions.json"),
      `${JSON.stringify(mergeSuggestions, null, 2)}\n`
    );

    logger.info(`wrote ${mergeSuggestions.length} merge suggestions to ${outputDir}`);
  } finally {
    db.close();
  }
}
