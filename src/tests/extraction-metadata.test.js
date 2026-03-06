import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";
import { persistExtractionResult } from "../db/extraction-store.js";

describe("persistExtractionResult metadata", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("stores extraction provider, model, prompt version, and ran timestamp", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO guilds (id, name, fetched_at)
      VALUES ('guild-1', 'Fringe Archivists', '2026-03-06T00:00:00.000Z');

      INSERT INTO channels (id, guild_id, parent_id, type, name, topic, is_nsfw, last_synced_at, accessible)
      VALUES ('channel-1', 'guild-1', NULL, 'GuildText', 'projects', NULL, 0, '2026-03-06T00:00:00.000Z', 1);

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
      VALUES ('m-1', 'channel-1', NULL, 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'launch site', 'launch website teaser https://example.com', NULL, 0, 5, 0, 1, 1);

      INSERT INTO analysis_units (
        id,
        unit_type,
        channel_id,
        thread_id,
        start_message_id,
        end_message_id,
        start_time,
        end_time,
        message_count,
        author_count,
        link_count,
        attachment_count,
        reaction_score,
        days_spanned,
        has_embeds,
        bot_message_count,
        keyword_hits,
        negative_keyword_hits,
        top_terms_json,
        representative_message_ids_json,
        eligible_for_extraction,
        heuristic_score,
        embedding_status,
        extraction_status
      )
      VALUES (
        'channel-window:channel-1:m-1:m-1',
        'channel_window',
        'channel-1',
        NULL,
        'm-1',
        'm-1',
        '2026-03-06T00:00:00.000Z',
        '2026-03-06T00:00:00.000Z',
        1,
        1,
        1,
        0,
        5,
        1,
        1,
        0,
        2,
        0,
        '[]',
        '["m-1"]',
        1,
        7.5,
        'pending',
        'pending'
      );
    `);

    const unit = {
      id: "channel-window:channel-1:m-1:m-1",
      startTime: "2026-03-06T00:00:00.000Z",
      endTime: "2026-03-06T00:00:00.000Z",
      messages: [
        {
          id: "m-1",
          contentNormalized: "launch website teaser https://example.com"
        }
      ]
    };

    persistExtractionResult(
      db,
      unit,
      {
        isProject: true,
        projectName: "Launch Project",
        alternateNames: [],
        summary: "Summary",
        categories: [],
        people: [],
        artifacts: [],
        timelineEvents: [],
        evidenceMessageIds: ["m-1"],
        confidence: 0.8,
        notes: null
      },
      {
        providerName: "openai",
        model: "gpt-5-mini",
        promptVersion: "2026-03-06.openai-v1",
        ranAt: "2026-03-06T10:00:00.000Z"
      }
    );

    const candidate = db
      .prepare(`
        SELECT
          extraction_provider AS extractionProvider,
          extraction_model AS extractionModel,
          extraction_prompt_version AS extractionPromptVersion,
          extraction_ran_at AS extractionRanAt
        FROM project_candidates
        WHERE id = ?
      `)
      .get("candidate:channel-window:channel-1:m-1:m-1");

    expect(candidate).toEqual({
      extractionProvider: "openai",
      extractionModel: "gpt-5-mini",
      extractionPromptVersion: "2026-03-06.openai-v1",
      extractionRanAt: "2026-03-06T10:00:00.000Z"
    });
  });
});
