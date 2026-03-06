const URL_PATTERN = /https?:\/\/[^\s<>()]+/g;

function replaceUserMentions(content, message) {
  let normalized = content;

  for (const [userId, user] of message.mentions.users) {
    const member = message.mentions.members?.get(userId);
    const label = member?.displayName ?? user.globalName ?? user.username;
    normalized = normalized.replaceAll(`<@${userId}>`, `@${label}`);
    normalized = normalized.replaceAll(`<@!${userId}>`, `@${label}`);
  }

  for (const [channelId, channel] of message.mentions.channels) {
    normalized = normalized.replaceAll(`<#${channelId}>`, `#${channel.name}`);
  }

  for (const [roleId, role] of message.mentions.roles) {
    normalized = normalized.replaceAll(`<@&${roleId}>`, `@${role.name}`);
  }

  return normalized;
}

function buildEmbedLines(message) {
  const lines = [];

  for (const embed of message.embeds) {
    const parts = [embed.title, embed.description].filter(Boolean);

    if (parts.length > 0) {
      lines.push(`[embed: ${parts.join(" - ")}]`);
    }

    if (embed.url) {
      lines.push(embed.url);
    }
  }

  return lines;
}

function buildAttachmentLines(message) {
  return [...message.attachments.values()].map((attachment) => `[attachment: ${attachment.name}]`);
}

export function extractUrlsFromText(text) {
  return text.match(URL_PATTERN) ?? [];
}

export function normalizeDiscordMessage(message) {
  const content = replaceUserMentions(message.content ?? "", message)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();

  return [content, ...buildEmbedLines(message), ...buildAttachmentLines(message)]
    .filter(Boolean)
    .join("\n")
    .trim();
}
