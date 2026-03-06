import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeReviewArtifacts } from "../export/markdown/write-review-artifacts.js";

describe("writeReviewArtifacts", () => {
  let tempDir;

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("writes review json files and one markdown file per project", () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fringe-archivist-"));

    const result = writeReviewArtifacts(
      [
        {
          id: "candidate:thread:thread-1",
          canonicalName: "Launch Week",
          summary: "Launch Week emerged in thread launch-week.",
          confidence: 0.82,
          status: "pending",
          firstSeenAt: "2026-03-06T00:00:00.000Z",
          lastSeenAt: "2026-03-07T00:00:00.000Z",
          categories: ["marketing", "website"],
          people: ["Alice", "Bob"],
          alternateNames: [],
          timelineEvents: [
            {
              date: "2026-03-06",
              description: "launch website teaser https://example.com"
            }
          ],
          sourceUnitIds: ["thread:thread-1"],
          sourceUnits: [
            {
              id: "thread:thread-1",
              unitType: "thread",
              channelName: "projects",
              threadName: "launch-week",
              startTime: "2026-03-06T00:00:00.000Z",
              endTime: "2026-03-07T00:00:00.000Z"
            }
          ],
          evidence: [
            {
              messageId: "m-1",
              excerpt: "launch website teaser https://example.com",
              rationale: "Representative evidence selected during extraction",
              timestamp: "2026-03-06T00:00:00.000Z",
              channelName: "projects",
              threadName: "launch-week"
            }
          ],
          links: [
            {
              url: "https://example.com",
              role: "website"
            }
          ],
          notes: "Discussion is currently bounded to a single day."
        }
      ],
      tempDir
    );

    expect(result.projectsWritten).toBe(1);
    expect(fs.existsSync(path.join(tempDir, "projects.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "review_queue.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "merge_suggestions.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "projects", "launch-week.md"))).toBe(true);

    const markdown = fs.readFileSync(path.join(tempDir, "projects", "launch-week.md"), "utf8");
    expect(markdown).toContain("# Launch Week");
    expect(markdown).toContain("## Evidence Excerpts");

    const reviewQueue = JSON.parse(fs.readFileSync(path.join(tempDir, "review_queue.json"), "utf8"));
    expect(reviewQueue).toHaveLength(1);
    expect(reviewQueue[0].canonicalName).toBe("Launch Week");
  });
});
