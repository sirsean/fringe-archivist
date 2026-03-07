import { createVisionProvider } from "../../analysis/vision/provider.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import {
  loadPendingDownloadedImagesForScoring,
  markAttachmentVisionError,
  saveAttachmentVisionResult
} from "../../db/attachment-store.js";
import { runMigrations } from "../../db/migrate.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "attachments:score" });

export async function runAttachmentsScore(options = {}) {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  runMigrations(config.databaseUrl);

  const provider = createVisionProvider(config, { logger });
  const db = openDatabase(config.databaseUrl);

  try {
    const attachments = loadPendingDownloadedImagesForScoring(db, config, {
      channelId: options.channel,
      limit: options.limit
    });

    let scoredCount = 0;
    let uninterestingCount = 0;
    let errorCount = 0;

    for (const attachment of attachments) {
      try {
        const analysis = await provider.scoreAttachment(attachment);
        saveAttachmentVisionResult(db, attachment, analysis, {
          providerName: provider.name,
          model: provider.model ?? provider.name,
          promptVersion: provider.promptVersion ?? null,
          ranAt: new Date().toISOString()
        });

        if (analysis.isInteresting) {
          scoredCount += 1;
        } else {
          uninterestingCount += 1;
        }
      } catch (error) {
        markAttachmentVisionError(db, attachment, error);
        errorCount += 1;
        logger.warn(
          `failed to score ${attachment.attachmentId} from message ${attachment.messageId} with ${provider.name}: ` +
            (error instanceof Error ? error.message : String(error))
        );
      }
    }

    logger.info(
      `processed ${attachments.length} downloaded images with ${provider.name}; ` +
        `${scoredCount} marked interesting, ${uninterestingCount} marked uninteresting, ${errorCount} errors`
    );
  } finally {
    db.close();
  }
}
