function formatMessage(level, name, message) {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] ${level.toUpperCase()}${name ? ` [${name}]` : ""} ${message}`;
}

export function createLogger(options = {}) {
  const { name } = options;

  return {
    info(message) {
      console.log(formatMessage("info", name, message));
    },
    warn(message) {
      console.warn(formatMessage("warn", name, message));
    },
    error(message) {
      console.error(formatMessage("error", name, message));
    }
  };
}
