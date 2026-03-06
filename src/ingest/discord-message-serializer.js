import { extractUrlsFromText, normalizeDiscordMessage } from "../normalize/message.js";

function extractReactionCount(message) {
  return [...message.reactions.cache.values()].reduce((total, reaction) => total + reaction.count, 0);
}

function buildAuthorRecord(message) {
  return {
    id: message.author.id,
    username: message.author.username,
    globalName: message.author.globalName ?? null,
    bot: Boolean(message.author.bot)
  };
}

function buildAttachmentRecords(message) {
  return [...message.attachments.values()].map((attachment) => ({
    messageId: message.id,
    attachmentId: attachment.id,
    filename: attachment.name,
    contentType: attachment.contentType ?? null,
    url: attachment.url
  }));
}

function buildLinkRecords(message) {
  const links = new Set([
    ...extractUrlsFromText(message.content ?? ""),
    ...message.embeds.map((embed) => embed.url).filter(Boolean)
  ]);

  return [...links].map((url) => {
    let domain = null;

    try {
      domain = new URL(url).hostname;
    } catch {
      domain = null;
    }

    return {
      messageId: message.id,
      url,
      domain
    };
  });
}

export function serializeDiscordMessage({ message, scope }) {
  const attachments = buildAttachmentRecords(message);
  const links = buildLinkRecords(message);

  return {
    author: buildAuthorRecord(message),
    message: {
      id: message.id,
      channelId: scope.channelId,
      threadId: scope.threadId ?? null,
      authorId: message.author.id,
      timestamp: message.createdAt.toISOString(),
      editedTimestamp: message.editedAt ? message.editedAt.toISOString() : null,
      contentRaw: message.content ?? "",
      contentNormalized: normalizeDiscordMessage(message),
      replyToMessageId: message.reference?.messageId ?? null,
      isPinned: Boolean(message.pinned),
      reactionCount: extractReactionCount(message),
      attachmentCount: attachments.length,
      linkCount: links.length,
      hasEmbed: message.embeds.length > 0
    },
    attachments,
    links
  };
}
