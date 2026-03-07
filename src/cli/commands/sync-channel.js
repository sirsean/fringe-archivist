import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { persistGuildDiscoverySnapshot } from "../../db/guild-discovery-store.js";
import { runMigrations } from "../../db/migrate.js";
import { upsertSyncState } from "../../db/sync-state-store.js";
import { withDiscordClient } from "../../discord/client.js";
import { discoverSingleScope } from "../../discord/discovery.js";
import { syncMessageScopes } from "../../ingest/message-sync.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "sync:channel" });

export async function runSyncChannel(options) {
  const { config } = loadConfig({
    strict: true,
    require: ["discordBotToken", "databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    await withDiscordClient(
      { token: config.discordBotToken },
      async (client) => {
        const discovery = await discoverSingleScope({
          client,
          channelId: options.channel,
          logger
        });

        persistGuildDiscoverySnapshot(db, discovery.snapshot);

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
          `synced ${discovery.messageScopes[0].scopeType} ${discovery.messageScopes[0].scopeId}: ` +
            `${messageResult.messagesSynced} messages`
        );
      }
    );
  } finally {
    db.close();
  }
}
