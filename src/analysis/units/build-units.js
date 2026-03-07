const MAX_WINDOW_MESSAGES = 100;
const MAX_WINDOW_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_WINDOW_GAP_MS = 6 * 60 * 60 * 1000;
const TOP_TERMS_LIMIT = 5;
const REPRESENTATIVE_MESSAGES_LIMIT = 3;
const TOKEN_PATTERN = /\b[a-z0-9][a-z0-9'-]{2,}\b/g;

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "all",
  "also",
  "and",
  "any",
  "are",
  "back",
  "been",
  "before",
  "being",
  "both",
  "but",
  "can",
  "channel",
  "discord",
  "for",
  "from",
  "get",
  "got",
  "had",
  "has",
  "have",
  "here",
  "how",
  "into",
  "just",
  "like",
  "lol",
  "maybe",
  "more",
  "need",
  "not",
  "now",
  "our",
  "out",
  "really",
  "server",
  "some",
  "that",
  "the",
  "their",
  "them",
  "there",
  "they",
  "this",
  "those",
  "thread",
  "today",
  "tomorrow",
  "very",
  "was",
  "were",
  "what",
  "when",
  "with",
  "would",
  "yeah",
  "yesterday",
  "you",
  "your"
]);

const POSITIVE_KEYWORDS = [
  "announce",
  "announcing",
  "campaign",
  "contest",
  "demo",
  "event",
  "giveaway",
  "launch",
  "merch",
  "newsletter",
  "partnership",
  "poster",
  "press",
  "prototype",
  "release",
  "screening",
  "ship",
  "shipping",
  "showcase",
  "teaser",
  "trailer",
  "website"
];

const NEGATIVE_KEYWORDS = [
  "bug",
  "error",
  "fix",
  "help",
  "issue",
  "lol",
  "meme",
  "oops",
  "support",
  "troubleshoot"
];

function dedupeSorted(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function toTimestamp(value) {
  return new Date(value).getTime();
}

function countDistinctDays(messages) {
  return new Set(messages.map((message) => message.timestamp.slice(0, 10))).size;
}

function countKeywordHits(messages, keywords) {
  let hits = 0;

  for (const message of messages) {
    const lower = message.contentNormalized.toLowerCase();

    for (const keyword of keywords) {
      if (lower.includes(keyword)) {
        hits += 1;
      }
    }
  }

  return hits;
}

function buildTopTerms(messages) {
  const counts = new Map();

  for (const message of messages) {
    const matches = message.contentNormalized.toLowerCase().match(TOKEN_PATTERN) ?? [];

    for (const token of matches) {
      if (STOP_WORDS.has(token) || token.startsWith("http")) {
        continue;
      }

      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((left, right) => {
      if (right[1] !== left[1]) {
        return right[1] - left[1];
      }

      return left[0].localeCompare(right[0]);
    })
    .slice(0, TOP_TERMS_LIMIT)
    .map(([term, count]) => ({ term, count }));
}

function scoreRepresentativeMessage(message) {
  const keywordHits = countKeywordHits([message], POSITIVE_KEYWORDS);

  return (
    message.reactionCount * 2 +
    message.attachmentCount * 3 +
    message.linkCount * 2 +
    (message.hasEmbed ? 2 : 0) +
    Math.min(keywordHits, 3) * 2 +
    Math.min(Math.floor(message.contentNormalized.length / 120), 2)
  );
}

function buildRepresentativeMessageIds(messages) {
  return [...messages]
    .sort((left, right) => {
      const scoreDelta = scoreRepresentativeMessage(right) - scoreRepresentativeMessage(left);

      if (scoreDelta !== 0) {
        return scoreDelta;
      }

      const timeDelta = toTimestamp(left.timestamp) - toTimestamp(right.timestamp);

      if (timeDelta !== 0) {
        return timeDelta;
      }

      return left.id.localeCompare(right.id);
    })
    .slice(0, REPRESENTATIVE_MESSAGES_LIMIT)
    .map((message) => message.id);
}

function finalizeUnit(unitType, messages) {
  const first = messages[0];
  const last = messages[messages.length - 1];
  const authorIds = new Set(messages.map((message) => message.authorId).filter(Boolean));
  const topTerms = buildTopTerms(messages);
  const representativeMessageIds = buildRepresentativeMessageIds(messages);
  const interestingAttachmentCount = messages.reduce(
    (total, message) => total + (message.interestingAttachmentCount ?? 0),
    0
  );
  const interestingAttachmentLabels = dedupeSorted(
    messages.flatMap((message) => message.interestingAttachmentLabels ?? [])
  ).slice(0, TOP_TERMS_LIMIT);

  return {
    id:
      unitType === "thread"
        ? `thread:${first.threadId}`
        : `channel-window:${first.channelId}:${first.id}:${last.id}`,
    unitType,
    channelId: first.channelId,
    threadId: first.threadId ?? null,
    startMessageId: first.id,
    endMessageId: last.id,
    startTime: first.timestamp,
    endTime: last.timestamp,
    messageCount: messages.length,
    authorCount: authorIds.size,
    linkCount: messages.reduce((total, message) => total + message.linkCount, 0),
    attachmentCount: messages.reduce((total, message) => total + message.attachmentCount, 0),
    reactionScore: messages.reduce((total, message) => total + message.reactionCount, 0),
    daysSpanned: countDistinctDays(messages),
    hasEmbeds: messages.some((message) => message.hasEmbed),
    botMessageCount: messages.filter((message) => message.authorBot).length,
    keywordHits: countKeywordHits(messages, POSITIVE_KEYWORDS),
    negativeKeywordHits: countKeywordHits(messages, NEGATIVE_KEYWORDS),
    interestingAttachmentCount,
    interestingAttachmentLabelsJson: JSON.stringify(interestingAttachmentLabels),
    topTermsJson: JSON.stringify(topTerms),
    representativeMessageIdsJson: JSON.stringify(representativeMessageIds)
  };
}

function loadInterestingAttachmentSignals(db) {
  return new Map(
    db
      .prepare(`
        SELECT
          attachment_vision_scores.message_id AS messageId,
          COUNT(*) AS interestingAttachmentCount,
          json_group_array(DISTINCT attachment_vision_scores.artifact_type) AS artifactTypesJson
        FROM attachment_vision_scores
        WHERE attachment_vision_scores.status = 'scored'
          AND attachment_vision_scores.interesting = 1
        GROUP BY attachment_vision_scores.message_id
      `)
      .all()
      .map((row) => [
        row.messageId,
        {
          interestingAttachmentCount: row.interestingAttachmentCount,
          interestingAttachmentLabels: JSON.parse(row.artifactTypesJson ?? "[]").filter(Boolean)
        }
      ])
  );
}

function buildThreadUnits(rows) {
  const units = [];
  let currentThreadId = null;
  let currentMessages = [];

  for (const row of rows) {
    if (row.threadId !== currentThreadId && currentMessages.length > 0) {
      units.push(finalizeUnit("thread", currentMessages));
      currentMessages = [];
    }

    currentThreadId = row.threadId;
    currentMessages.push(row);
  }

  if (currentMessages.length > 0) {
    units.push(finalizeUnit("thread", currentMessages));
  }

  return units;
}

function shouldStartNewWindow(windowRows, nextRow) {
  if (windowRows.length === 0) {
    return false;
  }

  const first = windowRows[0];
  const previous = windowRows[windowRows.length - 1];
  const gapMs = toTimestamp(nextRow.timestamp) - toTimestamp(previous.timestamp);
  const durationMs = toTimestamp(nextRow.timestamp) - toTimestamp(first.timestamp);

  return (
    windowRows.length >= MAX_WINDOW_MESSAGES ||
    gapMs > MAX_WINDOW_GAP_MS ||
    durationMs > MAX_WINDOW_DURATION_MS
  );
}

function buildChannelWindowUnits(rows) {
  const units = [];
  let currentChannelId = null;
  let currentWindow = [];

  for (const row of rows) {
    const channelChanged = row.channelId !== currentChannelId;

    if ((channelChanged || shouldStartNewWindow(currentWindow, row)) && currentWindow.length > 0) {
      units.push(finalizeUnit("channel_window", currentWindow));
      currentWindow = [];
    }

    currentChannelId = row.channelId;
    currentWindow.push(row);
  }

  if (currentWindow.length > 0) {
    units.push(finalizeUnit("channel_window", currentWindow));
  }

  return units;
}

function loadThreadMessages(db) {
  return db
    .prepare(`
      SELECT
        messages.id AS id,
        messages.channel_id AS channelId,
        messages.thread_id AS threadId,
        messages.author_id AS authorId,
        messages.timestamp AS timestamp,
        messages.content_normalized AS contentNormalized,
        messages.reaction_count AS reactionCount,
        messages.attachment_count AS attachmentCount,
        messages.link_count AS linkCount,
        messages.has_embed AS hasEmbed,
        COALESCE(authors.bot, 0) AS authorBot
      FROM messages
      LEFT JOIN authors ON authors.id = messages.author_id
      WHERE thread_id IS NOT NULL
      ORDER BY thread_id, timestamp, id
    `)
    .all();
}

function loadChannelMessages(db) {
  return db
    .prepare(`
      SELECT
        messages.id AS id,
        messages.channel_id AS channelId,
        messages.thread_id AS threadId,
        messages.author_id AS authorId,
        messages.timestamp AS timestamp,
        messages.content_normalized AS contentNormalized,
        messages.reaction_count AS reactionCount,
        messages.attachment_count AS attachmentCount,
        messages.link_count AS linkCount,
        messages.has_embed AS hasEmbed,
        COALESCE(authors.bot, 0) AS authorBot
      FROM messages
      LEFT JOIN authors ON authors.id = messages.author_id
      WHERE thread_id IS NULL
      ORDER BY channel_id, timestamp, id
    `)
    .all();
}

function applyAttachmentSignals(rows, attachmentSignals) {
  return rows.map((row) => {
    const signal = attachmentSignals.get(row.id);

    return {
      ...row,
      interestingAttachmentCount: signal?.interestingAttachmentCount ?? 0,
      interestingAttachmentLabels: signal?.interestingAttachmentLabels ?? []
    };
  });
}

export function buildAnalysisUnits(db) {
  const attachmentSignals = loadInterestingAttachmentSignals(db);
  const threadUnits = buildThreadUnits(applyAttachmentSignals(loadThreadMessages(db), attachmentSignals));
  const channelWindowUnits = buildChannelWindowUnits(
    applyAttachmentSignals(loadChannelMessages(db), attachmentSignals)
  );

  return [...threadUnits, ...channelWindowUnits];
}
