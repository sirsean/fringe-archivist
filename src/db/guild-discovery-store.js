function upsertGuild(db, guild) {
  db.prepare(`
    INSERT INTO guilds (id, name, fetched_at)
    VALUES (@id, @name, @fetchedAt)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      fetched_at = excluded.fetched_at
  `).run(guild);
}

function upsertChannels(db, channels) {
  const statement = db.prepare(`
    INSERT INTO channels (
      id,
      guild_id,
      parent_id,
      type,
      name,
      topic,
      is_nsfw,
      last_synced_at,
      accessible
    )
    VALUES (
      @id,
      @guildId,
      @parentId,
      @type,
      @name,
      @topic,
      @isNsfw,
      @lastSyncedAt,
      @accessible
    )
    ON CONFLICT(id) DO UPDATE SET
      guild_id = excluded.guild_id,
      parent_id = excluded.parent_id,
      type = excluded.type,
      name = excluded.name,
      topic = excluded.topic,
      is_nsfw = excluded.is_nsfw,
      last_synced_at = excluded.last_synced_at,
      accessible = excluded.accessible
  `);

  for (const channel of channels) {
    statement.run({
      ...channel,
      isNsfw: channel.isNsfw ? 1 : 0,
      accessible: channel.accessible ? 1 : 0
    });
  }
}

function upsertThreads(db, threads) {
  const statement = db.prepare(`
    INSERT INTO threads (
      id,
      parent_channel_id,
      name,
      archived,
      locked,
      created_at,
      last_synced_at
    )
    VALUES (
      @id,
      @parentChannelId,
      @name,
      @archived,
      @locked,
      @createdAt,
      @lastSyncedAt
    )
    ON CONFLICT(id) DO UPDATE SET
      parent_channel_id = excluded.parent_channel_id,
      name = excluded.name,
      archived = excluded.archived,
      locked = excluded.locked,
      created_at = excluded.created_at,
      last_synced_at = excluded.last_synced_at
  `);

  for (const thread of threads) {
    statement.run({
      ...thread,
      archived: thread.archived ? 1 : 0,
      locked: thread.locked ? 1 : 0
    });
  }
}

function upsertGuildSyncState(db, guildId, syncedAt) {
  db.prepare(`
    INSERT INTO sync_state (
      scope_type,
      scope_id,
      oldest_message_fetched,
      newest_message_fetched,
      last_success_at,
      status
    )
    VALUES (
      'guild',
      ?,
      NULL,
      NULL,
      ?,
      'metadata_synced'
    )
    ON CONFLICT(scope_type, scope_id) DO UPDATE SET
      last_success_at = excluded.last_success_at,
      status = excluded.status
  `).run(guildId, syncedAt);
}

export function persistGuildDiscoverySnapshot(db, snapshot) {
  const syncedAt = new Date().toISOString();

  const persist = db.transaction(() => {
    upsertGuild(db, {
      ...snapshot.guild,
      fetchedAt: syncedAt
    });
    upsertChannels(db, snapshot.channels.map((channel) => ({
      ...channel,
      lastSyncedAt: syncedAt
    })));
    upsertThreads(db, snapshot.threads.map((thread) => ({
      ...thread,
      lastSyncedAt: syncedAt
    })));
    upsertGuildSyncState(db, snapshot.guild.id, syncedAt);
  });

  persist();

  return {
    channelsUpserted: snapshot.channels.length,
    threadsUpserted: snapshot.threads.length
  };
}
