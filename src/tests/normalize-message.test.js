import { describe, expect, it } from "vitest";
import { extractUrlsFromText, normalizeDiscordMessage } from "../normalize/message.js";

describe("normalizeDiscordMessage", () => {
  it("replaces mentions and preserves embed and attachment context", () => {
    const message = {
      content: "check <@123> in <#456> with <@&789> https://example.com",
      mentions: {
        users: new Map([["123", { username: "alice", globalName: "Alice" }]]),
        members: new Map([["123", { displayName: "Alice D." }]]),
        channels: new Map([["456", { name: "projects" }]]),
        roles: new Map([["789", { name: "mods" }]])
      },
      embeds: [
        {
          title: "Launch plan",
          description: "Review checklist",
          url: "https://docs.example.com"
        }
      ],
      attachments: new Map([["att-1", { name: "brief.pdf" }]])
    };

    expect(normalizeDiscordMessage(message)).toBe(
      [
        "check @Alice D. in #projects with @mods https://example.com",
        "[embed: Launch plan - Review checklist]",
        "https://docs.example.com",
        "[attachment: brief.pdf]"
      ].join("\n")
    );
  });
});

describe("extractUrlsFromText", () => {
  it("extracts http and https urls", () => {
    expect(extractUrlsFromText("a https://example.com b http://test.local/c")).toEqual([
      "https://example.com",
      "http://test.local/c"
    ]);
  });
});
