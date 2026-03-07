import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import {
  loadPendingImageAttachmentsForFetch,
  saveAttachmentFetchResult
} from "../../db/attachment-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";
import { downloadAttachmentBlob } from "../../ingest/attachments/fetch.js";

const logger = createLogger({ name: "attachments:fetch" });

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

    for (const attachment of attachments) {
      const result = await downloadAttachmentBlob(attachment, config);
      saveAttachmentFetchResult(db, attachment, result);

      if (result.fetchStatus === "downloaded") {
        downloadedCount += 1;
      } else if (result.fetchStatus === "download_error") {
        errorCount += 1;
        logger.warn(
          `failed to download ${attachment.attachmentId} from message ${attachment.messageId}: ${result.lastError}`
        );
      } else {
        skippedCount += 1;
      }
    }

    logger.info(
      `processed ${attachments.length} image attachments; ` +
        `${downloadedCount} downloaded, ${skippedCount} skipped, ${errorCount} errors`
    );
  } finally {
    db.close();
  }
}
