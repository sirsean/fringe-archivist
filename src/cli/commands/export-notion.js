import { exportProjectsToNotion } from "../../export/notion/export-pending-review.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "export:notion" });

function parseStatus(value) {
  if (!["pending", "approved", "rejected", "reviewed", "all"].includes(value)) {
    throw new Error(`Unsupported export:notion status "${value}"`);
  }

  return value;
}

export async function runExportNotion(options = {}) {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl", "notionToken", "notionParentPageId"]
  });

  if (!config.enableNotionExport) {
    throw new Error("ENABLE_NOTION_EXPORT must be true before running export:notion");
  }

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const result = await exportProjectsToNotion(db, config, {
      logger,
      status: parseStatus(options.status ?? "pending"),
      limit: Number.isInteger(options.limit) ? options.limit : undefined
    });

    if (!config.notionDatabaseId && result.databaseId) {
      logger.info(`set NOTION_DATABASE_ID=${result.databaseId} in your .env to reuse the same Notion database`);
    }
  } finally {
    db.close();
  }
}
