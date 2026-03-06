const MAX_WINDOW_MESSAGES = 100;
const MAX_WINDOW_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_WINDOW_GAP_MS = 6 * 60 * 60 * 1000;

function toTimestamp(value) {
  return new Date(value).getTime();
}

function finalizeUnit(unitType, messages) {
  const first = messages[0];
  const last = messages[messages.length - 1];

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
    messageCount: messages.length
  };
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
        id,
        channel_id AS channelId,
        thread_id AS threadId,
        timestamp
      FROM messages
      WHERE thread_id IS NOT NULL
      ORDER BY thread_id, timestamp, id
    `)
    .all();
}

function loadChannelMessages(db) {
  return db
    .prepare(`
      SELECT
        id,
        channel_id AS channelId,
        thread_id AS threadId,
        timestamp
      FROM messages
      WHERE thread_id IS NULL
      ORDER BY channel_id, timestamp, id
    `)
    .all();
}

export function buildAnalysisUnits(db) {
  const threadUnits = buildThreadUnits(loadThreadMessages(db));
  const channelWindowUnits = buildChannelWindowUnits(loadChannelMessages(db));

  return [...threadUnits, ...channelWindowUnits];
}
