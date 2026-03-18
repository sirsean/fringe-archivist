import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { loadProjectForExportById, loadProjectsForExport } from "../db/review-export-store.js";
import { applyMigrations } from "../db/migrate.js";

describe("loadProjectsForExport", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("supports approved-only and reviewed-only filtering", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    db.exec(`
      INSERT INTO project_candidates (
        id,
        canonical_name,
        summary,
        first_seen_at,
        last_seen_at,
        confidence,
        status,
        source_unit_ids_json,
        alternate_names_json,
        categories_json,
        people_json,
        timeline_events_json,
        notes,
        review_notes,
        reviewed_at
      )
      VALUES
        ('candidate:pending', 'Pending Project', 'Summary', '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z', 0.5, 'pending', '[]', '[]', '[]', '[]', '[]', NULL, NULL, NULL),
        ('candidate:approved', 'Approved Project', 'Summary', '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z', 0.8, 'approved', '[]', '[]', '[]', '[]', '[]', NULL, 'looks good', '2026-03-07T00:00:00.000Z'),
        ('candidate:rejected', 'Rejected Project', 'Summary', '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z', 0.2, 'rejected', '[]', '[]', '[]', '[]', '[]', NULL, 'not enough evidence', '2026-03-07T00:00:00.000Z');
    `);

    expect(loadProjectsForExport(db)).toHaveLength(3);
    expect(loadProjectsForExport(db, { mode: "approved-only" }).map((project) => project.id)).toEqual([
      "candidate:approved"
    ]);
    expect(loadProjectsForExport(db, { mode: "reviewed-only" }).map((project) => project.id)).toEqual([
      "candidate:approved",
      "candidate:rejected"
    ]);
  });

  it("loads a single project without materializing the full export set", () => {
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
      VALUES ('m-1', 'channel-1', NULL, 'user-1', '2026-03-06T00:00:00.000Z', NULL, 'launch site', 'launch website teaser', NULL, 0, 0, 0, 0, 0);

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
        'unit-1',
        'channel_window',
        'channel-1',
        NULL,
        'm-1',
        'm-1',
        '2026-03-06T00:00:00.000Z',
        '2026-03-06T00:00:00.000Z',
        1,
        1,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        '[]',
        '["m-1"]',
        1,
        0.5,
        'pending',
        'extracted'
      );

      INSERT INTO project_candidates (
        id,
        canonical_name,
        summary,
        first_seen_at,
        last_seen_at,
        confidence,
        status,
        source_unit_ids_json,
        alternate_names_json,
        categories_json,
        people_json,
        timeline_events_json,
        notes
      )
      VALUES ('candidate:1', 'Launch Week', 'Summary', '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z', 0.82, 'pending', '["unit-1"]', '[]', '["marketing"]', '["Alice"]', '[]', NULL);

      INSERT INTO project_evidence (project_candidate_id, message_id, excerpt, rationale)
      VALUES ('candidate:1', 'm-1', 'launch website teaser', 'Representative evidence selected during extraction');
    `);

    const project = loadProjectForExportById(db, "candidate:1");

    expect(project.id).toBe("candidate:1");
    expect(project.canonicalName).toBe("Launch Week");
    expect(project.evidence).toHaveLength(1);
    expect(project.sourceUnits).toHaveLength(1);
  });
});
