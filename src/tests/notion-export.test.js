import { describe, expect, it } from "vitest";
import {
  buildNotionAttachmentImageBlock,
  buildNotionDatabasePayload,
  buildNotionProjectBlocks,
  buildNotionProjectProperties
} from "../export/notion/format.js";
import { normalizeNotionId } from "../export/notion/client.js";

function buildProject() {
  return {
    id: "candidate:thread:thread-1",
    canonicalName: "Launch Week",
    summary: "Launch Week emerged in thread launch-week.",
    confidence: 0.82,
    status: "pending",
    firstSeenAt: "2026-03-06T00:00:00.000Z",
    lastSeenAt: "2026-03-07T00:00:00.000Z",
    categories: ["marketing", "website"],
    people: ["Alice", "Bob"],
    sourceUnits: [
      {
        id: "thread:thread-1",
        channelName: "projects",
        threadName: "launch-week",
        discordUrl: "https://discord.com/channels/guild-1/thread-1",
        startTime: "2026-03-06T00:00:00.000Z",
        endTime: "2026-03-07T00:00:00.000Z"
      }
    ],
    timelineEvents: [
      {
        date: "2026-03-06",
        description: "launch website teaser https://example.com"
      }
    ],
    evidence: [
      {
        messageId: "m-1",
        excerpt: "launch website teaser https://example.com",
        discordUrl: "https://discord.com/channels/guild-1/thread-1/m-1",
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
    interestingAttachments: [
      {
        filename: "poster.png",
        summary: "Poster draft with event details.",
        sourceUrl: "https://cdn.example.com/poster.png"
      }
    ],
    notes: "Discussion is currently bounded to a single day.",
    reviewNotes: "Needs owner confirmation."
  };
}

describe("notion export formatting", () => {
  it("normalizes raw notion ids", () => {
    expect(normalizeNotionId("3200987b0aa5810f967cfbed5802717f")).toBe(
      "3200987b-0aa5-810f-967c-fbed5802717f"
    );
  });

  it("builds a database payload under a parent page", () => {
    const payload = buildNotionDatabasePayload({
      parentPageId: "3200987b-0aa5-810f-967c-fbed5802717f"
    });

    expect(payload.parent.page_id).toBe("3200987b-0aa5-810f-967c-fbed5802717f");
    expect(payload.initial_data_source.properties.Name).toBeDefined();
    expect(payload.initial_data_source.properties["Candidate ID"]).toBeDefined();
  });

  it("maps project properties and rich page blocks", () => {
    const project = buildProject();
    const syncedAt = "2026-03-18T12:00:00.000Z";
    const properties = buildNotionProjectProperties(project, { syncedAt });
    const blocks = buildNotionProjectBlocks(project, { syncedAt });

    expect(properties.Name.title[0].text.content).toBe("Launch Week");
    expect(properties["Candidate ID"].rich_text[0].text.content).toBe("candidate:thread:thread-1");
    expect(properties["Last Synced At"].date.start).toBe(syncedAt);
    expect(blocks.some((block) => block.type === "heading_2" && block.heading_2.rich_text[0].text.content === "Evidence")).toBe(true);
    expect(
      blocks.some((block) =>
        block.type === "bulleted_list_item" &&
        block.bulleted_list_item.rich_text.some((entry) => entry.text?.link?.url === "https://discord.com/channels/guild-1/thread-1/m-1")
      )
    ).toBe(true);
  });

  it("renders invalid project links as plain text instead of Notion hyperlinks", () => {
    const project = buildProject();
    project.links = [
      {
        url: "attachmentId:991012190700052510",
        role: "poster"
      }
    ];

    const blocks = buildNotionProjectBlocks(project, { syncedAt: "2026-03-18T12:00:00.000Z" });
    const invalidLinkBlock = blocks.find(
      (block) =>
        block.type === "bulleted_list_item" &&
        block.bulleted_list_item.rich_text.some(
          (entry) => entry.text?.content === "attachmentId:991012190700052510"
        )
    );

    expect(invalidLinkBlock).toBeDefined();
    expect(
      invalidLinkBlock.bulleted_list_item.rich_text.some((entry) => entry.text?.link?.url)
    ).toBe(false);
  });

  it("builds an uploaded image block with caption text", () => {
    const block = buildNotionAttachmentImageBlock(
      {
        filename: "poster.png",
        summary: "Poster draft with event details."
      },
      "a3f9d3e2-1abc-42de-b904-badc0ffee000"
    );

    expect(block.type).toBe("image");
    expect(block.image.type).toBe("file_upload");
    expect(block.image.file_upload.id).toBe("a3f9d3e2-1abc-42de-b904-badc0ffee000");
    expect(block.image.caption[0].text.content).toBe("poster.png");
  });
});
