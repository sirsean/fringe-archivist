import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import {
  loadPendingImageAttachmentsForFetch,
  saveAttachmentFetchResult
} from "../../db/attachment-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";
import { downloadAttachmentBlob } from "../../ingest/attachments/fetch.js";
import { createProgressHeartbeat } from "../../shared/progress.js";

const logger = createLogger({ name: "attachments:fetch" });
const ATTACHMENT_FETCH_HEARTBEAT_COUNT = 10;
const ATTACHMENT_FETCH_HEARTBEAT_MS = 30_000;

export async function runAttachmentsFetch(options = {}) {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const db = openDatabase(config.databaseUrl);

  try {
    const attachments = loadPendingImageAttachmentsForFetch(db, {
      channelId: options.channel,
      limit: options.limit
    });

    let downloadedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;
    let missingCount = 0;
    let processedCount = 0;
    const heartbeat = createProgressHeartbeat(logger, {
      everyCount: ATTACHMENT_FETCH_HEARTBEAT_COUNT,
      everyMs: ATTACHMENT_FETCH_HEARTBEAT_MS
    });

    for (const attachment of attachments) {
      const result = await downloadAttachmentBlob(attachment, config);
      saveAttachmentFetchResult(db, attachment, result);
      processedCount += 1;

      if (result.fetchStatus === "downloaded") {
        downloadedCount += 1;
      } else if (result.fetchStatus === "download_missing") {
        missingCount += 1;
      } else if (result.fetchStatus === "download_error") {
        errorCount += 1;
        logger.warn(
          `failed to download ${attachment.attachmentId} from message ${attachment.messageId}: ${result.lastError}`
        );
      } else {
        skippedCount += 1;
      }

      heartbeat.maybeLog(
        processedCount,
        () =>
          `batch progress ${processedCount}/${attachments.length}; ` +
          `${downloadedCount} downloaded, ${skippedCount} skipped, ${missingCount} missing, ${errorCount} errors`
      );
    }

    logger.info(
      `processed ${attachments.length} image attachments; ` +
        `${downloadedCount} downloaded, ${skippedCount} skipped, ${missingCount} missing, ${errorCount} errors`
    );
  } finally {
    db.close();
  }
}
