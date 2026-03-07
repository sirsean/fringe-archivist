import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { persistGuildDiscoverySnapshot } from "../../db/guild-discovery-store.js";
import { runMigrations } from "../../db/migrate.js";
import { upsertSyncState } from "../../db/sync-state-store.js";
import { withDiscordClient } from "../../discord/client.js";
import { discoverGuild } from "../../discord/discovery.js";
import { syncMessageScopes } from "../../ingest/message-sync.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "sync:guild" });

export async function runSyncGuild() {
  const { config } = loadConfig({
    strict: true,
    require: ["discordBotToken", "discordGuildId", "databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    await withDiscordClient(
      { token: config.discordBotToken },
      async (client) => {
        const discovery = await discoverGuild({
          client,
          guildId: config.discordGuildId,
          logger
        });

        const metadataResult = persistGuildDiscoverySnapshot(db, discovery.snapshot);
        const messageResult = await syncMessageScopes({
          db,
          scopes: discovery.messageScopes,
          maxMessagesPerRun: config.maxMessagesPerRun,
          logger
        });

        upsertSyncState(db, {
          scopeType: "guild",
          scopeId: discovery.snapshot.guild.id,
          lastSuccessAt: new Date().toISOString(),
          status:
            messageResult.scopesFailed > 0
              ? "message_sync_partial"
              : messageResult.scopesInProgress > 0 || messageResult.scopesRemaining > 0
                ? "message_backfill_in_progress"
                : "message_sync_complete"
        });

        logger.info(
          `synced guild ${discovery.snapshot.guild.id}: ` +
            `${metadataResult.channelsUpserted} channels, ` +
            `${metadataResult.threadsUpserted} threads, ` +
            `${messageResult.messagesSynced} messages across ${messageResult.scopesAttempted} scopes`
        );
      }
    );
  } finally {
    db.close();
  }
}
