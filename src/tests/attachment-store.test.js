import { afterEach, describe, expect, it } from "vitest";
import {
  loadAttachmentVisionScores,
  loadPendingDownloadedImagesForScoring,
  loadPendingImageAttachmentsForFetch,
  markAttachmentVisionError,
  saveAttachmentFetchResult,
  saveAttachmentVisionResult
} from "../db/attachment-store.js";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";

describe("attachment store", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("tracks image download and vision analysis state", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO guilds (id, name, fetched_at)
      VALUES ('guild-1', 'Fringe', '2026-03-06T00:00:00.000Z');

      INSERT INTO channels (id, guild_id, parent_id, type, name, topic, is_nsfw, last_synced_at, accessible)
      VALUES ('channel-1', 'guild-1', NULL, 'GuildText', 'artifacts', NULL, 0, '2026-03-06T00:00:00.000Z', 1);

      INSERT INTO authors (id, username, global_name, bot)
      VALUES ('user-1', 'alice', 'Alice', 0);

      INSERT INTO messages (
        id,
        channel_id,
        thread_id,
        author_id,
        timestamp,
        edited_timestamp,
        content_raw,
        content_normalized,
        reply_to_message_id,
        is_pinned,
        reaction_count,
        attachment_count,
        link_count,
        has_embed
      )
      VALUES
        ('m-1', 'channel-1', NULL, 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'poster', 'poster draft', NULL, 0, 0, 1, 0, 0),
        ('m-2', 'channel-1', NULL, 'user-1', '2026-03-06T01:00:00.000Z', NULL, 'pdf', 'meeting notes', NULL, 0, 0, 1, 0, 0);

      INSERT INTO message_attachments (message_id, attachment_id, filename, content_type, url)
      VALUES
        ('m-1', 'att-1', 'poster.png', 'image/png', 'https://cdn.example.com/poster.png'),
        ('m-2', 'att-2', 'notes.pdf', 'application/pdf', 'https://cdn.example.com/notes.pdf');
    `);

    const pendingFetch = loadPendingImageAttachmentsForFetch(db);
    expect(pendingFetch).toHaveLength(1);
    expect(pendingFetch[0].attachmentId).toBe("att-1");

    saveAttachmentFetchResult(
      db,
      pendingFetch[0],
      {
        fetchStatus: "downloaded",
        contentType: "image/png",
        storagePath: "/tmp/poster.png",
        sha256: "abc123",
        byteSize: 1234,
        fetchedAt: "2026-03-06T02:00:00.000Z"
      }
    );

    expect(loadPendingImageAttachmentsForFetch(db)).toHaveLength(0);

    const scoringQueue = loadPendingDownloadedImagesForScoring(
      db,
      {
        visionMaxImageBytes: 8 * 1024 * 1024
      },
      {}
    );

    expect(scoringQueue).toHaveLength(1);
    expect(scoringQueue[0].storagePath).toBe("/tmp/poster.png");

    saveAttachmentVisionResult(
      db,
      scoringQueue[0],
      {
        isInteresting: true,
        interestingScore: 0.94,
        artifactType: "poster",
        summary: "Promotional poster with release information.",
        labels: ["poster", "text-heavy"],
        rationale: "Contains a concrete promotional artifact.",
        responseId: "resp_123",
        usage: {
          inputTokens: 100,
          outputTokens: 20
        }
      },
      {
        providerName: "openai",
        model: "gpt-5-mini",
        promptVersion: "test",
        ranAt: "2026-03-06T02:05:00.000Z"
      }
    );

    expect(loadPendingDownloadedImagesForScoring(db, { visionMaxImageBytes: 8 * 1024 * 1024 }, {})).toHaveLength(0);

    const stored = loadAttachmentVisionScores(db);
    expect(stored).toHaveLength(1);
    expect(stored[0].interesting).toBe(true);
    expect(stored[0].labels).toEqual(["poster", "text-heavy"]);
  });

  it("marks scoring failures without crashing persistence", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO guilds (id, name, fetched_at)
      VALUES ('guild-1', 'Fringe', '2026-03-06T00:00:00.000Z');

      INSERT INTO channels (id, guild_id, parent_id, type, name, topic, is_nsfw, last_synced_at, accessible)
      VALUES ('channel-1', 'guild-1', NULL, 'GuildText', 'artifacts', NULL, 0, '2026-03-06T00:00:00.000Z', 1);

      INSERT INTO authors (id, username, global_name, bot)
      VALUES ('user-1', 'alice', 'Alice', 0);

      INSERT INTO messages (
        id,
        channel_id,
        thread_id,
        author_id,
        timestamp,
        edited_timestamp,
        content_raw,
        content_normalized,
        reply_to_message_id,
        is_pinned,
        reaction_count,
        attachment_count,
        link_count,
        has_embed
      )
      VALUES ('m-1', 'channel-1', NULL, 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'poster', 'poster draft', NULL, 0, 0, 1, 0, 0);

      INSERT INTO message_attachments (message_id, attachment_id, filename, content_type, url)
      VALUES ('m-1', 'att-1', 'poster.png', 'image/png', 'https://cdn.example.com/poster.png');

      INSERT INTO attachment_blobs (
        message_id,
        attachment_id,
        source_url,
        content_type,
        storage_path,
        sha256,
        byte_size,
        fetched_at,
        fetch_status
      )
      VALUES ('m-1', 'att-1', 'https://cdn.example.com/poster.png', 'image/png', '/tmp/poster.png', 'abc', 123, '2026-03-06T02:00:00.000Z', 'downloaded');
    `);

    const scoringQueue = loadPendingDownloadedImagesForScoring(db, { visionMaxImageBytes: 8 * 1024 * 1024 }, {});
    markAttachmentVisionError(db, scoringQueue[0], new Error("vision failed"));

    const row = db
      .prepare(`
        SELECT status, last_error AS lastError
        FROM attachment_vision_scores
        WHERE message_id = 'm-1' AND attachment_id = 'att-1'
      `)
      .get();

    expect(row.status).toBe("score_error");
    expect(row.lastError).toContain("vision failed");
  });
});
