import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { applyMigrations } from "../db/migrate.js";
import { persistGuildDiscoverySnapshot } from "../db/guild-discovery-store.js";
import { persistSerializedMessages } from "../db/message-store.js";
import { upsertSyncState } from "../db/sync-state-store.js";

describe("persistSerializedMessages", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("upserts authors, messages, links, and attachments idempotently", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    persistGuildDiscoverySnapshot(db, {
      guild: {
        id: "guild-1",
        name: "Fringe Archivists",
        fetchedAt: "2026-03-06T00:00:00.000Z"
      },
      channels: [
        {
          id: "channel-1",
          guildId: "guild-1",
          parentId: null,
          type: "GuildText",
          name: "projects",
          topic: null,
          isNsfw: false,
          lastSyncedAt: "2026-03-06T00:00:00.000Z",
          accessible: true
        }
      ],
      threads: []
    });

    upsertSyncState(db, {
      scopeType: "channel",
      scopeId: "channel-1",
      status: "pending"
    });

    const originalRows = [
      {
        author: {
          id: "user-1",
          username: "archivist",
          globalName: "Archivist",
          bot: false
        },
        message: {
          id: "message-1",
          channelId: "channel-1",
          threadId: null,
          authorId: "user-1",
          timestamp: "2026-03-06T00:00:00.000Z",
          editedTimestamp: null,
          contentRaw: "launch https://example.com",
          contentNormalized: "launch https://example.com\n[attachment: brief.pdf]",
          replyToMessageId: null,
          isPinned: false,
          reactionCount: 2,
          attachmentCount: 1,
          linkCount: 1,
          hasEmbed: false
        },
        attachments: [
          {
            messageId: "message-1",
            attachmentId: "attachment-1",
            filename: "brief.pdf",
            contentType: "application/pdf",
            url: "https://cdn.example.com/brief.pdf"
          }
        ],
        links: [
          {
            messageId: "message-1",
            url: "https://example.com",
            domain: "example.com"
          }
        ]
      }
    ];

    const updatedRows = [
      {
        ...originalRows[0],
        message: {
          ...originalRows[0].message,
          editedTimestamp: "2026-03-06T01:00:00.000Z",
          contentRaw: "launch updated https://example.com https://example.org",
          contentNormalized: "launch updated https://example.com https://example.org",
          reactionCount: 4,
          attachmentCount: 0,
          linkCount: 2
        },
        attachments: [],
        links: [
          {
            messageId: "message-1",
            url: "https://example.com",
            domain: "example.com"
          },
          {
            messageId: "message-1",
            url: "https://example.org",
            domain: "example.org"
          }
        ]
      }
    ];

    persistSerializedMessages(db, originalRows);
    persistSerializedMessages(db, updatedRows);

    expect(db.prepare("SELECT COUNT(*) AS count FROM authors").get().count).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS count FROM messages").get().count).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS count FROM message_attachments").get().count).toBe(0);
    expect(db.prepare("SELECT COUNT(*) AS count FROM message_links").get().count).toBe(2);

    const message = db
      .prepare(`
        SELECT content_raw AS contentRaw, reaction_count AS reactionCount, attachment_count AS attachmentCount
        FROM messages
        WHERE id = ?
      `)
      .get("message-1");

    expect(message.contentRaw).toBe("launch updated https://example.com https://example.org");
    expect(message.reactionCount).toBe(4);
    expect(message.attachmentCount).toBe(0);
  });
});
