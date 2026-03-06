import { loadConfig } from "../../config/index.js";
import { createLogger } from "../../shared/logger.js";
import { runMigrations } from "../../db/migrate.js";

const logger = createLogger({ name: "db:migrate" });

export async function runDbMigrate() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });
  const appliedMigrations = runMigrations(config.databaseUrl);

  if (appliedMigrations.length === 0) {
    logger.info("database is already up to date");
    return;
  }

  for (const name of appliedMigrations) {
    logger.info(`applied migration ${name}`);
  }
}
