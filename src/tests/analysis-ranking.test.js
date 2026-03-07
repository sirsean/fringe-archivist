import { afterEach, describe, expect, it } from "vitest";
import { buildAnalysisUnits } from "../analysis/units/build-units.js";
import { scoreAnalysisUnits } from "../analysis/ranking/score-units.js";
import { replaceAnalysisUnits } from "../db/analysis-unit-store.js";
import {
  loadAnalysisUnitsForRanking,
  saveAnalysisUnitScores
} from "../db/analysis-unit-ranking-store.js";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";

describe("scoreAnalysisUnits", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("marks project-like units eligible and leaves noisy units ineligible", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO guilds (id, name, fetched_at)
      VALUES ('guild-1', 'Fringe Archivists', '2026-03-06T00:00:00.000Z');

      INSERT INTO channels (id, guild_id, parent_id, type, name, topic, is_nsfw, last_synced_at, accessible)
      VALUES
        ('channel-1', 'guild-1', NULL, 'GuildText', 'projects', NULL, 0, '2026-03-06T00:00:00.000Z', 1),
        ('channel-2', 'guild-1', NULL, 'GuildText', 'support', NULL, 0, '2026-03-06T00:00:00.000Z', 1);

      INSERT INTO threads (id, parent_channel_id, name, archived, locked, created_at, last_synced_at)
      VALUES ('thread-1', 'channel-1', 'launch-week', 0, 0, '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z');

      INSERT INTO authors (id, username, global_name, bot)
      VALUES
        ('user-1', 'alice', 'Alice', 0),
        ('user-2', 'bob', 'Bob', 0),
        ('bot-1', 'helperbot', 'Helper Bot', 1);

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
        ('m-1', 'channel-1', 'thread-1', 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'launch site', 'launch website teaser https://example.com', NULL, 0, 5, 0, 1, 1),
        ('m-2', 'channel-1', 'thread-1', 'user-2', '2026-03-07T00:00:00.000Z', NULL, 'poster draft', 'poster draft for the campaign', NULL, 0, 3, 1, 0, 0),
        ('m-3', 'channel-2', NULL, 'bot-1', '2026-03-06T01:00:00.000Z', NULL, 'help', 'support help bug fix', NULL, 0, 0, 0, 0, 0),
        ('m-4', 'channel-2', NULL, 'bot-1', '2026-03-06T01:05:00.000Z', NULL, 'issue', 'issue fix support', NULL, 0, 0, 0, 0, 0),
        ('m-5', 'channel-2', NULL, 'bot-1', '2026-03-06T01:10:00.000Z', NULL, 'oops', 'oops bug help', NULL, 0, 0, 0, 0, 0);

      INSERT INTO message_attachments (message_id, attachment_id, filename, content_type, url)
      VALUES ('m-2', 'att-1', 'poster.png', 'image/png', 'https://cdn.example.com/poster.png');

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
      VALUES ('m-2', 'att-1', 'https://cdn.example.com/poster.png', 'image/png', '/tmp/poster.png', 'abc', 123, '2026-03-06T03:10:00.000Z', 'downloaded');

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
        'm-2',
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

    replaceAnalysisUnits(db, buildAnalysisUnits(db));
    const scores = scoreAnalysisUnits(loadAnalysisUnitsForRanking(db));
    const result = saveAnalysisUnitScores(db, scores);

    expect(result.unitsRanked).toBe(2);
    expect(result.eligibleUnits).toBe(1);

    const rankedUnits = db
      .prepare(`
        SELECT
          id,
          heuristic_score AS heuristicScore,
          eligible_for_extraction AS eligibleForExtraction,
          author_count AS authorCount,
          keyword_hits AS keywordHits,
          negative_keyword_hits AS negativeKeywordHits,
          interesting_attachment_count AS interestingAttachmentCount
        FROM analysis_units
        ORDER BY id
      `)
      .all();

    expect(rankedUnits).toEqual([
      {
        id: "channel-window:channel-2:m-3:m-5",
        heuristicScore: -12.5,
        eligibleForExtraction: 0,
        authorCount: 1,
        keywordHits: 0,
        negativeKeywordHits: 10,
        interestingAttachmentCount: 0
      },
      {
        id: "thread:thread-1",
        heuristicScore: 24.17,
        eligibleForExtraction: 1,
        authorCount: 2,
        keywordHits: 5,
        negativeKeywordHits: 0,
        interestingAttachmentCount: 1
      }
    ]);
  });
});
