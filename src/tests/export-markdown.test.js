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
              discordUrl: "https://discord.com/channels/guild-1/thread-1",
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
              discordUrl: "https://discord.com/channels/guild-1/thread-1/m-1",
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
          interestingAttachments: [
            {
              messageId: "m-1",
              attachmentId: "att-1",
              filename: "poster.png",
              sourceUrl: "https://cdn.example.com/poster.png",
              storagePath: "/tmp/poster.png",
              artifactType: "poster",
              interestingScore: 0.95,
              summary: "Poster draft with event details.",
              labels: ["poster", "event"],
              rationale: "Concrete project artifact.",
              timestamp: "2026-03-06T00:00:00.000Z",
              channelName: "projects",
              threadName: "launch-week"
            }
          ],
          notes: "Discussion is currently bounded to a single day.",
          reviewNotes: null,
          reviewedAt: null
        },
        {
          id: "candidate:thread:thread-2",
          canonicalName: "Launch Week",
          summary: "Another reference to Launch Week.",
          confidence: 0.71,
          status: "pending",
          firstSeenAt: "2026-03-08T00:00:00.000Z",
          lastSeenAt: "2026-03-08T04:00:00.000Z",
          categories: ["marketing"],
          people: ["Alice", "Cara"],
          alternateNames: [],
          timelineEvents: [],
          sourceUnitIds: ["thread:thread-2"],
          sourceUnits: [
            {
              id: "thread:thread-2",
              unitType: "thread",
              channelName: "projects",
              threadName: "launch-week-followup",
              startTime: "2026-03-08T00:00:00.000Z",
              endTime: "2026-03-08T04:00:00.000Z"
            }
          ],
          evidence: [],
          links: [
            {
              url: "https://example.com",
              role: "website"
            }
          ],
          interestingAttachments: [],
          notes: null,
          reviewNotes: "Approved after manual spot check.",
          reviewedAt: "2026-03-09T00:00:00.000Z"
        }
      ],
      tempDir
    );

    expect(result.projectsWritten).toBe(2);
    expect(result.mergeSuggestionsWritten).toBe(1);
    expect(fs.existsSync(path.join(tempDir, "projects.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "review_queue.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "merge_suggestions.json"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "projects.csv"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, "projects", "launch-week.md"))).toBe(true);
    expect(fs.readdirSync(path.join(tempDir, "projects")).filter((file) => file.endsWith(".md"))).toHaveLength(2);

    const markdown = fs.readFileSync(path.join(tempDir, "projects", "launch-week.md"), "utf8");
    expect(markdown).toContain("# Launch Week");
    expect(markdown).toContain("## Evidence Excerpts");
    expect(markdown).toContain("[Jump to Discord](https://discord.com/channels/guild-1/thread-1/m-1)");
    expect(markdown).toContain("[Open in Discord](https://discord.com/channels/guild-1/thread-1)");
    expect(markdown).toContain("## Interesting Attachments");
    expect(markdown).toContain("poster.png");
    expect(markdown).toContain("## Review Notes");

    const reviewQueue = JSON.parse(fs.readFileSync(path.join(tempDir, "review_queue.json"), "utf8"));
    expect(reviewQueue).toHaveLength(2);
    expect(reviewQueue[0].canonicalName).toBe("Launch Week");
    expect(reviewQueue[0].interestingAttachmentCount).toBe(1);

    const mergeSuggestions = JSON.parse(
      fs.readFileSync(path.join(tempDir, "merge_suggestions.json"), "utf8")
    );
    expect(mergeSuggestions).toHaveLength(1);
    expect(mergeSuggestions[0].reasons).toEqual(
      expect.arrayContaining(["exact_normalized_title_match", "shared_urls", "shared_people"])
    );

    const csv = fs.readFileSync(path.join(tempDir, "projects.csv"), "utf8");
    expect(csv).toContain("id,name,status,confidence");
    expect(csv).toContain("candidate:thread:thread-1,Launch Week,pending,0.82");
  });
});
