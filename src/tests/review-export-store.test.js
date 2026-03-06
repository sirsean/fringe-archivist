import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { loadProjectsForExport } from "../db/review-export-store.js";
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
});
