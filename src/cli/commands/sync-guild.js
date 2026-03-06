import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { persistGuildDiscoverySnapshot } from "../../db/guild-discovery-store.js";
import { runMigrations } from "../../db/migrate.js";
import { withDiscordClient } from "../../discord/client.js";
import { fetchGuildDiscoverySnapshot } from "../../discord/discovery.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "sync:guild" });

export async function runSyncGuild() {
  const { config } = loadConfig({
    strict: true,
    require: ["discordBotToken", "discordGuildId", "databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const snapshot = await withDiscordClient(
    { token: config.discordBotToken },
    async (client) => fetchGuildDiscoverySnapshot({
      client,
      guildId: config.discordGuildId,
      logger
    })
  );

  const db = openDatabase(config.databaseUrl);

  try {
    const result = persistGuildDiscoverySnapshot(db, snapshot);

    logger.info(
      `synced guild ${snapshot.guild.id}: ` +
        `${result.channelsUpserted} channels, ${result.threadsUpserted} threads`
    );
  } finally {
    db.close();
  }
}
