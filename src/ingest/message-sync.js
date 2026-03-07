import { serializeDiscordMessage } from "./discord-message-serializer.js";
import { persistSerializedMessages } from "../db/message-store.js";
import { getSyncState, upsertSyncState } from "../db/sync-state-store.js";
import { createProgressHeartbeat } from "../shared/progress.js";

const FETCH_LIMIT = 100;
const MESSAGE_SYNC_HEARTBEAT_COUNT = 1000;
const MESSAGE_SYNC_HEARTBEAT_MS = 30_000;

function sortMessagesAscending(collection) {
  return [...collection.values()].sort((left, right) => left.createdTimestamp - right.createdTimestamp);
}

async function fetchBatch(channel, options) {
  return channel.messages.fetch({
    ...options,
    cache: false
  });
}

async function syncNewerMessages({ db, scope, state, budget, logger }) {
  if (!state?.newestMessageFetched || budget <= 0) {
    return {
      messagesSynced: 0,
      oldestMessageId: state?.oldestMessageFetched ?? null,
      newestMessageId: state?.newestMessageFetched ?? null
    };
  }

  let messagesSynced = 0;
  let after = state.newestMessageFetched;
  let oldestMessageId = state.oldestMessageFetched ?? null;
  let newestMessageId = state.newestMessageFetched;
  const heartbeat = createProgressHeartbeat(logger, {
    everyCount: MESSAGE_SYNC_HEARTBEAT_COUNT,
    everyMs: MESSAGE_SYNC_HEARTBEAT_MS
  });

  while (messagesSynced < budget) {
    const batch = await fetchBatch(scope.channel, {
      after,
      limit: Math.min(FETCH_LIMIT, budget - messagesSynced)
    });
    const messages = sortMessagesAscending(batch);

    if (messages.length === 0) {
      break;
    }

    const rows = messages.map((message) => serializeDiscordMessage({ message, scope }));
    persistSerializedMessages(db, rows);

    messagesSynced += rows.length;
    oldestMessageId ??= rows[0].message.id;
    newestMessageId = rows[rows.length - 1].message.id;
    after = newestMessageId;
    heartbeat.maybeLog(
      messagesSynced,
      () => `syncing newer messages for ${scope.scopeType} ${scope.scopeId}: ${messagesSynced} messages so far`
    );

    if (messages.length < Math.min(FETCH_LIMIT, budget - messagesSynced + rows.length)) {
      break;
    }
  }

  logger.info(`synced ${messagesSynced} newer messages for ${scope.scopeType} ${scope.scopeId}`);

  return {
    messagesSynced,
    oldestMessageId,
    newestMessageId
  };
}

async function syncOlderMessages({ db, scope, state, budget, logger }) {
  if (budget <= 0 || state?.status === "message_backfill_complete") {
    return {
      messagesSynced: 0,
      oldestMessageId: state?.oldestMessageFetched ?? null,
      newestMessageId: state?.newestMessageFetched ?? null,
      backfillComplete: state?.status === "message_backfill_complete"
    };
  }

  let messagesSynced = 0;
  let before = state?.oldestMessageFetched ?? undefined;
  let oldestMessageId = state?.oldestMessageFetched ?? null;
  let newestMessageId = state?.newestMessageFetched ?? null;
  let backfillComplete = false;
  const heartbeat = createProgressHeartbeat(logger, {
    everyCount: MESSAGE_SYNC_HEARTBEAT_COUNT,
    everyMs: MESSAGE_SYNC_HEARTBEAT_MS
  });

  while (messagesSynced < budget) {
    const limit = Math.min(FETCH_LIMIT, budget - messagesSynced);
    const batch = await fetchBatch(scope.channel, {
      before,
      limit
    });
    const messages = sortMessagesAscending(batch);

    if (messages.length === 0) {
      backfillComplete = true;
      break;
    }

    const rows = messages.map((message) => serializeDiscordMessage({ message, scope }));
    persistSerializedMessages(db, rows);

    messagesSynced += rows.length;
    oldestMessageId = rows[0].message.id;
    newestMessageId ??= rows[rows.length - 1].message.id;
    before = oldestMessageId;
    heartbeat.maybeLog(
      messagesSynced,
      () => `syncing older messages for ${scope.scopeType} ${scope.scopeId}: ${messagesSynced} messages so far`
    );

    if (messages.length < limit) {
      backfillComplete = true;
      break;
    }
  }

  logger.info(`synced ${messagesSynced} older messages for ${scope.scopeType} ${scope.scopeId}`);

  return {
    messagesSynced,
    oldestMessageId,
    newestMessageId,
    backfillComplete
  };
}

async function syncScopeMessages({ db, scope, budget, logger }) {
  const initialState = getSyncState(db, scope.scopeType, scope.scopeId);

  try {
    const newer = await syncNewerMessages({
      db,
      scope,
      state: initialState,
      budget,
      logger
    });

    const older = await syncOlderMessages({
      db,
      scope,
      state: {
        ...initialState,
        oldestMessageFetched: newer.oldestMessageId ?? initialState?.oldestMessageFetched ?? null,
        newestMessageFetched: newer.newestMessageId ?? initialState?.newestMessageFetched ?? null
      },
      budget: budget - newer.messagesSynced,
      logger
    });

    const syncedAt = new Date().toISOString();
    const oldestMessageFetched =
      older.oldestMessageId ?? newer.oldestMessageId ?? initialState?.oldestMessageFetched ?? null;
    const newestMessageFetched =
      older.newestMessageId ?? newer.newestMessageId ?? initialState?.newestMessageFetched ?? null;
    const status = older.backfillComplete ? "message_backfill_complete" : "message_backfill_in_progress";

    upsertSyncState(db, {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      oldestMessageFetched,
      newestMessageFetched,
      lastSuccessAt: syncedAt,
      status
    });

    return {
      scopeId: scope.scopeId,
      scopeType: scope.scopeType,
      messagesSynced: newer.messagesSynced + older.messagesSynced,
      status
    };
  } catch (error) {
    upsertSyncState(db, {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      oldestMessageFetched: initialState?.oldestMessageFetched ?? null,
      newestMessageFetched: initialState?.newestMessageFetched ?? null,
      lastSuccessAt: initialState?.lastSuccessAt ?? null,
      status: "message_sync_error"
    });

    logger.warn(
      `failed to sync ${scope.scopeType} ${scope.scopeId}: ` +
        (error instanceof Error ? error.message : String(error))
    );

    return {
      scopeId: scope.scopeId,
      scopeType: scope.scopeType,
      messagesSynced: 0,
      status: "message_sync_error"
    };
  }
}

export async function syncMessageScopes({ db, scopes, maxMessagesPerRun, logger }) {
  const results = [];
  let remainingBudget = maxMessagesPerRun;

  for (const scope of scopes) {
    if (remainingBudget <= 0) {
      break;
    }

    const result = await syncScopeMessages({
      db,
      scope,
      budget: remainingBudget,
      logger
    });

    remainingBudget -= result.messagesSynced;
    results.push(result);
  }

  return {
    scopeResults: results,
    messagesSynced: results.reduce((total, result) => total + result.messagesSynced, 0),
    scopesAttempted: results.length,
    scopesFailed: results.filter((result) => result.status === "message_sync_error").length,
    scopesInProgress: results.filter((result) => result.status === "message_backfill_in_progress").length,
    scopesRemaining: Math.max(scopes.length - results.length, 0)
  };
}
