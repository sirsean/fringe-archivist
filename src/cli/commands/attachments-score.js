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
import { createProgressHeartbeat } from "../../shared/progress.js";

const logger = createLogger({ name: "attachments:score" });
const ATTACHMENT_SCORE_HEARTBEAT_COUNT = 5;
const ATTACHMENT_SCORE_HEARTBEAT_MS = 30_000;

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
    let processedCount = 0;
    const heartbeat = createProgressHeartbeat(logger, {
      everyCount: ATTACHMENT_SCORE_HEARTBEAT_COUNT,
      everyMs: ATTACHMENT_SCORE_HEARTBEAT_MS
    });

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

      processedCount += 1;
      heartbeat.maybeLog(
        processedCount,
        () =>
          `batch progress ${processedCount}/${attachments.length} with ${provider.name}; ` +
          `${scoredCount} interesting, ${uninterestingCount} uninteresting, ${errorCount} errors`
      );
    }

    logger.info(
      `processed ${attachments.length} downloaded images with ${provider.name}; ` +
        `${scoredCount} marked interesting, ${uninterestingCount} marked uninteresting, ${errorCount} errors`
    );
  } finally {
    db.close();
  }
}
