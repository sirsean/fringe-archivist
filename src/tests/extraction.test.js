import { afterEach, describe, expect, it } from "vitest";
import { buildAnalysisUnits } from "../analysis/units/build-units.js";
import { scoreAnalysisUnits } from "../analysis/ranking/score-units.js";
import { createExtractionProvider } from "../analysis/extraction/provider.js";
import { replaceAnalysisUnits } from "../db/analysis-unit-store.js";
import { loadAnalysisUnitsForRanking, saveAnalysisUnitScores } from "../db/analysis-unit-ranking-store.js";
import { openDatabase } from "../db/connection.js";
import { loadEligibleUnitsForExtraction, persistExtractionResult } from "../db/extraction-store.js";
import { applyMigrations } from "../db/migrate.js";

describe("extraction pipeline", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("extracts validated project candidates from eligible units", async () => {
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
        ('m-3', 'channel-2', NULL, 'bot-1', '2026-03-06T01:00:00.000Z', NULL, 'help', 'support help bug fix', NULL, 0, 0, 0, 0, 0);

      INSERT INTO message_links (message_id, url, domain)
      VALUES ('m-1', 'https://example.com', 'example.com');

      INSERT INTO message_attachments (message_id, attachment_id, filename, content_type, url)
      VALUES ('m-2', 'attachment-1', 'poster.png', 'image/png', 'https://cdn.example.com/poster.png');
    `);

    replaceAnalysisUnits(db, buildAnalysisUnits(db));
    saveAnalysisUnitScores(db, scoreAnalysisUnits(loadAnalysisUnitsForRanking(db)));

    const provider = createExtractionProvider({});
    const units = loadEligibleUnitsForExtraction(db);

    expect(units).toHaveLength(1);

    const extractedProject = await provider.extract(units[0]);
    const result = persistExtractionResult(db, units[0], extractedProject);

    expect(result.status).toBe("extracted");

    const candidate = db
      .prepare(`
        SELECT
          id,
          canonical_name AS canonicalName,
          summary,
          confidence,
          categories_json AS categoriesJson,
          people_json AS peopleJson,
          timeline_events_json AS timelineEventsJson
        FROM project_candidates
      `)
      .get();

    expect(candidate.id).toBe("candidate:thread:thread-1");
    expect(candidate.canonicalName).toBe("Launch Week");
    expect(candidate.summary).toContain("Launch Week emerged");
    expect(candidate.confidence).toBeGreaterThan(0.5);
    expect(JSON.parse(candidate.categoriesJson)).toEqual(
      expect.arrayContaining(["marketing", "website", "release"])
    );
    expect(JSON.parse(candidate.peopleJson)).toEqual(["Alice", "Bob"]);
    expect(JSON.parse(candidate.timelineEventsJson)).toHaveLength(2);

    expect(db.prepare("SELECT COUNT(*) AS count FROM project_evidence").get().count).toBe(2);
    expect(db.prepare("SELECT COUNT(*) AS count FROM project_links").get().count).toBe(1);

    const extractionStatus = db
      .prepare("SELECT extraction_status AS extractionStatus FROM analysis_units WHERE id = ?")
      .get("thread:thread-1");

    expect(extractionStatus.extractionStatus).toBe("extracted");
  });
});
