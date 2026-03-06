import { ChannelType } from "discord.js";

function serializeChannelType(channelType) {
  return ChannelType[channelType] ?? String(channelType);
}

function isThreadParentChannel(channel) {
  return Boolean(channel?.threads && typeof channel.threads.fetchArchived === "function");
}

async function fetchArchivedThreadsForParent(parentChannel, logger) {
  const variants =
    parentChannel.type === ChannelType.GuildText || parentChannel.type === ChannelType.GuildAnnouncement
      ? [{ type: "public" }, { type: "private" }]
      : [{}];

  const threads = [];

  for (const variant of variants) {
    try {
      const result = await parentChannel.threads.fetchArchived(
        { ...variant, fetchAll: true },
        false
      );

      threads.push(...result.threads.values());
    } catch (error) {
      const scope = variant.type ? `${variant.type} archived threads` : "archived threads";
      logger.warn(
        `failed to fetch ${scope} for channel ${parentChannel.id}: ` +
          (error instanceof Error ? error.message : String(error))
      );
    }
  }

  return threads;
}

function toGuildRecord(guild) {
  return {
    id: guild.id,
    name: guild.name,
    fetchedAt: new Date().toISOString()
  };
}

function toChannelRecord(channel) {
  return {
    id: channel.id,
    guildId: channel.guild.id,
    parentId: channel.parentId ?? null,
    type: serializeChannelType(channel.type),
    name: channel.name,
    topic: "topic" in channel ? channel.topic ?? null : null,
    isNsfw: "nsfw" in channel ? Boolean(channel.nsfw) : false,
    lastSyncedAt: new Date().toISOString(),
    accessible: "viewable" in channel ? Boolean(channel.viewable) : true
  };
}

function toThreadRecord(thread) {
  return {
    id: thread.id,
    parentChannelId: thread.parentId,
    name: thread.name,
    archived: Boolean(thread.archived),
    locked: Boolean(thread.locked),
    createdAt: thread.createdAt ? thread.createdAt.toISOString() : null,
    lastSyncedAt: new Date().toISOString()
  };
}

function isMessageSyncableChannel(channel) {
  return channel?.isTextBased?.() && !channel.isDMBased() && typeof channel.messages?.fetch === "function";
}

function compareByName(left, right) {
  return left.name.localeCompare(right.name);
}

function buildChannelScopes(channels) {
  return channels
    .filter((channel) => !channel.isThread?.() && isMessageSyncableChannel(channel))
    .sort((left, right) => {
      const leftPosition = left.rawPosition ?? 0;
      const rightPosition = right.rawPosition ?? 0;

      if (leftPosition !== rightPosition) {
        return leftPosition - rightPosition;
      }

      return compareByName(left, right);
    })
    .map((channel) => ({
      scopeType: "channel",
      scopeId: channel.id,
      channelId: channel.id,
      threadId: null,
      channel
    }));
}

function buildThreadScopes(threads) {
  return threads
    .filter((thread) => isMessageSyncableChannel(thread) && Boolean(thread.parentId))
    .sort((left, right) => {
      if (left.parentId !== right.parentId) {
        return left.parentId.localeCompare(right.parentId);
      }

      return compareByName(left, right);
    })
    .map((thread) => ({
      scopeType: "thread",
      scopeId: thread.id,
      channelId: thread.parentId,
      threadId: thread.id,
      channel: thread
    }));
}

export async function discoverGuild({ client, guildId, logger }) {
  const guild = await client.guilds.fetch(guildId);
  const fetchedChannels = await guild.channels.fetch();
  const channels = [...fetchedChannels.values()].filter(Boolean);

  logger.info(`fetched ${channels.length} channels from guild ${guild.id}`);

  const activeThreadsResult = await guild.channels.fetchActiveThreads(false);
  const threadMap = new Map(activeThreadsResult.threads.map((thread) => [thread.id, thread]));

  const threadParents = channels.filter(isThreadParentChannel);

  for (const parentChannel of threadParents) {
    const archivedThreads = await fetchArchivedThreadsForParent(parentChannel, logger);

    for (const thread of archivedThreads) {
      threadMap.set(thread.id, thread);
    }
  }

  logger.info(`fetched ${threadMap.size} threads from guild ${guild.id}`);

  return {
    snapshot: {
      guild: toGuildRecord(guild),
      channels: channels.map(toChannelRecord),
      threads: [...threadMap.values()]
        .filter((thread) => Boolean(thread.parentId))
        .map(toThreadRecord)
    },
    messageScopes: [
      ...buildChannelScopes(channels),
      ...buildThreadScopes([...threadMap.values()])
    ]
  };
}
