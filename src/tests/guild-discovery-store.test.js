import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../db/connection.js";
import { persistGuildDiscoverySnapshot } from "../db/guild-discovery-store.js";
import { applyMigrations } from "../db/migrate.js";

describe("persistGuildDiscoverySnapshot", () => {
  let db;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it("upserts guild, channels, threads, and sync state idempotently", () => {
    db = openDatabase(":memory:");
    applyMigrations(db);

    const firstSnapshot = {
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
          topic: "Track launches",
          isNsfw: false,
          lastSyncedAt: "2026-03-06T00:00:00.000Z",
          accessible: true
        }
      ],
      threads: [
        {
          id: "thread-1",
          parentChannelId: "channel-1",
          name: "Launch week",
          archived: false,
          locked: false,
          createdAt: "2026-03-06T00:00:00.000Z",
          lastSyncedAt: "2026-03-06T00:00:00.000Z"
        }
      ]
    };

    const secondSnapshot = {
      ...firstSnapshot,
      guild: {
        ...firstSnapshot.guild,
        name: "Fringe Archaeology"
      },
      channels: [
        {
          ...firstSnapshot.channels[0],
          topic: "Track launches and campaigns"
        }
      ],
      threads: [
        {
          ...firstSnapshot.threads[0],
          archived: true
        }
      ]
    };

    persistGuildDiscoverySnapshot(db, firstSnapshot);
    persistGuildDiscoverySnapshot(db, secondSnapshot);

    expect(db.prepare("SELECT COUNT(*) AS count FROM guilds").get().count).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS count FROM channels").get().count).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS count FROM threads").get().count).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS count FROM sync_state").get().count).toBe(1);

    const guild = db.prepare("SELECT name FROM guilds WHERE id = ?").get("guild-1");
    const channel = db.prepare("SELECT topic FROM channels WHERE id = ?").get("channel-1");
    const thread = db.prepare("SELECT archived FROM threads WHERE id = ?").get("thread-1");
    const syncState = db
      .prepare("SELECT status FROM sync_state WHERE scope_type = 'guild' AND scope_id = ?")
      .get("guild-1");

    expect(guild.name).toBe("Fringe Archaeology");
    expect(channel.topic).toBe("Track launches and campaigns");
    expect(thread.archived).toBe(1);
    expect(syncState.status).toBe("metadata_synced");
  });
});
