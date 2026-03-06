import { beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../config/index.js";
import { resolveDatabasePath } from "../db/paths.js";

const managedEnvKeys = [
  "DATABASE_URL",
  "DISCORD_BOT_TOKEN",
  "DISCORD_GUILD_ID",
  "MODEL_PROVIDER",
  "EMBEDDING_MODEL",
  "EXTRACTION_MODEL",
  "MAX_CHANNEL_CONCURRENCY",
  "MAX_MESSAGES_PER_RUN",
  "ENABLE_NOTION_EXPORT"
];

describe("loadConfig", () => {
  beforeEach(() => {
    for (const key of managedEnvKeys) {
      delete process.env[key];
    }
  });

  it("reports missing required values in non-strict mode", () => {
    const result = loadConfig({
      strict: false,
      require: ["databaseUrl", "discordBotToken"]
    });

    expect(result.errors).toContain("DATABASE_URL is required");
    expect(result.errors).toContain("DISCORD_BOT_TOKEN is required");
  });

  it("loads database-only configuration when only databaseUrl is required", () => {
    process.env.DATABASE_URL = "./var/test.sqlite";

    const result = loadConfig({
      strict: true,
      require: ["databaseUrl"]
    });

    expect(result.config.databaseUrl).toBe("./var/test.sqlite");
    expect(result.config.enableNotionExport).toBe(false);
    expect(result.config.maxChannelConcurrency).toBe(3);
  });
});

describe("resolveDatabasePath", () => {
  it("supports file: paths", () => {
    expect(resolveDatabasePath("file:./var/test.sqlite")).toMatch(/var\/test\.sqlite$/);
  });
});
