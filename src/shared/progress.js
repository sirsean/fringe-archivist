export function createProgressHeartbeat(logger, options = {}) {
  const everyCount = options.everyCount ?? 1;
  const everyMs = options.everyMs ?? 30_000;

  let lastLoggedAt = Date.now();
  let lastLoggedCount = 0;

  return {
    maybeLog(currentCount, messageFactory) {
      if (currentCount <= lastLoggedCount) {
        return;
      }

      const now = Date.now();
      const crossedCountThreshold = currentCount - lastLoggedCount >= everyCount;
      const crossedTimeThreshold = now - lastLoggedAt >= everyMs;

      if (!crossedCountThreshold && !crossedTimeThreshold) {
        return;
      }

      logger.info(messageFactory());
      lastLoggedAt = now;
      lastLoggedCount = currentCount;
    }
  };
}
