import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";
import { countProjectCandidates, listProjectCandidates, updateProjectCandidateStatus } from "../db/review-store.js";

describe("review workflow", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("lists pending candidates and updates approval status", () => {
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
        notes
      )
      VALUES
        (
          'candidate:1',
          'Launch Week',
          'Summary',
          '2026-03-06T00:00:00.000Z',
          '2026-03-07T00:00:00.000Z',
          0.82,
          'pending',
          '[]',
          '[]',
          '["marketing"]',
          '["Alice"]',
          '[]',
          NULL
        ),
        (
          'candidate:2',
          'Support Thread',
          'Summary',
          '2026-03-06T00:00:00.000Z',
          '2026-03-07T00:00:00.000Z',
          0.31,
          'approved',
          '[]',
          '[]',
          '[]',
          '[]',
          '[]',
          NULL
        );
    `);

    const pending = listProjectCandidates(db);
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe("candidate:1");

    const result = updateProjectCandidateStatus(db, "candidate:1", "approved", "Looks solid");
    expect(result.updated).toBe(true);

    expect(listProjectCandidates(db)).toHaveLength(0);
    const approved = listProjectCandidates(db, { status: "approved" });
    expect(approved).toHaveLength(2);
    expect(approved[0].reviewNotes).toBe("Looks solid");
    expect(approved[0].reviewedAt).toBeTruthy();
    expect(listProjectCandidates(db, { status: "reviewed" })).toHaveLength(2);
  });

  it("supports paginated candidate listings", () => {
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
        notes
      )
      VALUES
        ('candidate:1', 'Top Candidate', 'Summary', '2026-03-06T00:00:00.000Z', '2026-03-06T00:00:00.000Z', 0.91, 'pending', '[]', '[]', '[]', '[]', '[]', NULL),
        ('candidate:2', 'Middle Candidate', 'Summary', '2026-03-06T01:00:00.000Z', '2026-03-06T01:00:00.000Z', 0.62, 'pending', '[]', '[]', '[]', '[]', '[]', NULL),
        ('candidate:3', 'Later Candidate', 'Summary', '2026-03-06T02:00:00.000Z', '2026-03-06T02:00:00.000Z', 0.62, 'pending', '[]', '[]', '[]', '[]', '[]', NULL);
    `);

    expect(countProjectCandidates(db, { status: "pending" })).toBe(3);

    const firstPage = listProjectCandidates(db, {
      status: "pending",
      limit: 2,
      offset: 0
    });
    const secondPage = listProjectCandidates(db, {
      status: "pending",
      limit: 2,
      offset: 2
    });

    expect(firstPage.map((project) => project.id)).toEqual(["candidate:1", "candidate:2"]);
    expect(secondPage.map((project) => project.id)).toEqual(["candidate:3"]);
  });
});
