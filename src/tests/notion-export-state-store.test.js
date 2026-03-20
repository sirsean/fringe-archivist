import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";
import {
  listNotionExportStates,
  recordNotionExportFailure,
  upsertNotionExportSuccess
} from "../db/notion-export-state-store.js";

describe("notion export state store", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("stores successful sync hashes and resets failure metadata", () => {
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
        source_unit_ids_json
      )
      VALUES (
        'candidate:1',
        'Launch Week',
        'Summary',
        '2026-03-06T00:00:00.000Z',
        '2026-03-07T00:00:00.000Z',
        0.82,
        'pending',
        '[]'
      );
    `);

    recordNotionExportFailure(db, {
      databaseId: "database-1",
      projectCandidateId: "candidate:1",
      notionPageId: "page-1",
      lastError: "boom"
    });

    upsertNotionExportSuccess(db, {
      databaseId: "database-1",
      projectCandidateId: "candidate:1",
      notionPageId: "page-1",
      contentHash: "hash-1",
      lastSuccessAt: "2026-03-18T22:00:00.000Z",
      lastAttemptAt: "2026-03-18T22:00:00.000Z"
    });

    expect(listNotionExportStates(db, "database-1")).toEqual([
      {
        databaseId: "database-1",
        projectCandidateId: "candidate:1",
        notionPageId: "page-1",
        contentHash: "hash-1",
        lastSuccessAt: "2026-03-18T22:00:00.000Z",
        lastAttemptAt: "2026-03-18T22:00:00.000Z",
        lastError: null,
        failureCount: 0
      }
    ]);
  });

  it("tracks repeated failures without discarding the last successful hash", () => {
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
        source_unit_ids_json
      )
      VALUES (
        'candidate:1',
        'Launch Week',
        'Summary',
        '2026-03-06T00:00:00.000Z',
        '2026-03-07T00:00:00.000Z',
        0.82,
        'pending',
        '[]'
      );
    `);

    upsertNotionExportSuccess(db, {
      databaseId: "database-1",
      projectCandidateId: "candidate:1",
      notionPageId: "page-1",
      contentHash: "hash-1",
      lastSuccessAt: "2026-03-18T22:00:00.000Z",
      lastAttemptAt: "2026-03-18T22:00:00.000Z"
    });

    recordNotionExportFailure(db, {
      databaseId: "database-1",
      projectCandidateId: "candidate:1",
      notionPageId: "page-1",
      lastError: "still broken",
      lastAttemptAt: "2026-03-18T22:05:00.000Z"
    });

    const [state] = listNotionExportStates(db, "database-1");
    expect(state.contentHash).toBe("hash-1");
    expect(state.lastSuccessAt).toBe("2026-03-18T22:00:00.000Z");
    expect(state.lastError).toBe("still broken");
    expect(state.failureCount).toBe(1);
  });
});
