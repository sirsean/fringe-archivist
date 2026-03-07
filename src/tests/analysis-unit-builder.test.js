import { afterEach, describe, expect, it } from "vitest";
import { buildAnalysisUnits } from "../analysis/units/build-units.js";
import { openDatabase } from "../db/connection.js";
import { replaceAnalysisUnits } from "../db/analysis-unit-store.js";
import { applyMigrations } from "../db/migrate.js";

describe("buildAnalysisUnits", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("builds thread units and rolling channel windows deterministically", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO guilds (id, name, fetched_at)
      VALUES ('guild-1', 'Fringe Archivists', '2026-03-06T00:00:00.000Z');

      INSERT INTO channels (id, guild_id, parent_id, type, name, topic, is_nsfw, last_synced_at, accessible)
      VALUES
        ('channel-1', 'guild-1', NULL, 'GuildText', 'projects', NULL, 0, '2026-03-06T00:00:00.000Z', 1),
        ('channel-2', 'guild-1', NULL, 'GuildText', 'general', NULL, 0, '2026-03-06T00:00:00.000Z', 1);

      INSERT INTO threads (id, parent_channel_id, name, archived, locked, created_at, last_synced_at)
      VALUES ('thread-1', 'channel-1', 'launch-week', 0, 0, '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z');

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
        ('m-1', 'channel-1', NULL, 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'a', 'a', NULL, 0, 0, 0, 0, 0),
        ('m-2', 'channel-1', NULL, 'user-1', '2026-03-06T01:00:00.000Z', NULL, 'b', 'b', NULL, 0, 0, 0, 0, 0),
        ('m-3', 'channel-1', NULL, 'user-1', '2026-03-06T10:00:01.000Z', NULL, 'c', 'c', NULL, 0, 0, 0, 0, 0),
        ('m-4', 'channel-1', 'thread-1', 'user-1', '2026-03-06T02:00:00.000Z', NULL, 'd', 'd', NULL, 0, 0, 0, 0, 0),
        ('m-5', 'channel-1', 'thread-1', 'user-1', '2026-03-06T03:00:00.000Z', NULL, 'e', 'e', NULL, 0, 0, 0, 0, 0),
        ('m-6', 'channel-2', NULL, 'user-1', '2026-03-06T04:00:00.000Z', NULL, 'f', 'f', NULL, 0, 0, 0, 0, 0);

      INSERT INTO message_attachments (message_id, attachment_id, filename, content_type, url)
      VALUES ('m-5', 'att-1', 'poster.png', 'image/png', 'https://cdn.example.com/poster.png');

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
      VALUES ('m-5', 'att-1', 'https://cdn.example.com/poster.png', 'image/png', '/tmp/poster.png', 'abc', 123, '2026-03-06T03:10:00.000Z', 'downloaded');

      INSERT INTO attachment_vision_scores (
        message_id,
        attachment_id,
        provider,
        model,
        prompt_version,
        status,
        interesting,
        interesting_score,
        artifact_type,
        summary,
        labels_json,
        rationale,
        analyzed_at
      )
      VALUES (
        'm-5',
        'att-1',
        'openai',
        'gpt-5-mini',
        'test',
        'scored',
        1,
        0.95,
        'poster',
        'Poster draft.',
        '["poster"]',
        'Project artifact.',
        '2026-03-06T03:15:00.000Z'
      );
    `);

    const units = buildAnalysisUnits(db);
    const result = replaceAnalysisUnits(db, units);

    expect(result.unitsWritten).toBe(4);

    const storedUnits = db
      .prepare(`
        SELECT
          id,
          unit_type AS unitType,
          channel_id AS channelId,
          thread_id AS threadId,
          start_message_id AS startMessageId,
          end_message_id AS endMessageId,
          message_count AS messageCount,
          interesting_attachment_count AS interestingAttachmentCount,
          interesting_attachment_labels_json AS interestingAttachmentLabelsJson
        FROM analysis_units
        ORDER BY id
      `)
      .all();

    expect(storedUnits).toEqual([
      {
        id: "channel-window:channel-1:m-1:m-2",
        unitType: "channel_window",
        channelId: "channel-1",
        threadId: null,
        startMessageId: "m-1",
        endMessageId: "m-2",
        messageCount: 2,
        interestingAttachmentCount: 0,
        interestingAttachmentLabelsJson: "[]"
      },
      {
        id: "channel-window:channel-1:m-3:m-3",
        unitType: "channel_window",
        channelId: "channel-1",
        threadId: null,
        startMessageId: "m-3",
        endMessageId: "m-3",
        messageCount: 1,
        interestingAttachmentCount: 0,
        interestingAttachmentLabelsJson: "[]"
      },
      {
        id: "channel-window:channel-2:m-6:m-6",
        unitType: "channel_window",
        channelId: "channel-2",
        threadId: null,
        startMessageId: "m-6",
        endMessageId: "m-6",
        messageCount: 1,
        interestingAttachmentCount: 0,
        interestingAttachmentLabelsJson: "[]"
      },
      {
        id: "thread:thread-1",
        unitType: "thread",
        channelId: "channel-1",
        threadId: "thread-1",
        startMessageId: "m-4",
        endMessageId: "m-5",
        messageCount: 2,
        interestingAttachmentCount: 1,
        interestingAttachmentLabelsJson: "[\"poster\"]"
      }
    ]);

    const secondResult = replaceAnalysisUnits(db, buildAnalysisUnits(db));
    expect(secondResult.unitsWritten).toBe(4);
    expect(db.prepare("SELECT COUNT(*) AS count FROM analysis_units").get().count).toBe(4);
  });
});
