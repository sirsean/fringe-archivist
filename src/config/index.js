import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  return value;
}, z.boolean());

const optionalStringFromEnv = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return value;
}, z.string().min(1).optional());

const fieldLabels = {
  discordBotToken: "DISCORD_BOT_TOKEN",
  discordGuildId: "DISCORD_GUILD_ID",
  databaseUrl: "DATABASE_URL",
  attachmentsDir: "ATTACHMENTS_DIR",
  attachmentMaxBytes: "ATTACHMENT_MAX_BYTES",
  modelProvider: "MODEL_PROVIDER",
  embeddingModel: "EMBEDDING_MODEL",
  extractionModel: "EXTRACTION_MODEL",
  visionModel: "VISION_MODEL",
  visionMaxImageBytes: "VISION_MAX_IMAGE_BYTES",
  openaiApiKey: "OPENAI_API_KEY",
  notionToken: "NOTION_TOKEN",
  notionParentPageId: "NOTION_PARENT_PAGE_ID",
  notionDatabaseId: "NOTION_DATABASE_ID"
};

const configSchema = z.object({
  nodeEnv: z.enum(["development", "test", "production"]).default("development"),
  discordBotToken: optionalStringFromEnv,
  discordGuildId: optionalStringFromEnv,
  databaseUrl: optionalStringFromEnv,
  attachmentsDir: optionalStringFromEnv,
  attachmentMaxBytes: z.coerce.number().int().positive().default(25 * 1024 * 1024),
  modelProvider: optionalStringFromEnv,
  embeddingModel: optionalStringFromEnv,
  extractionModel: optionalStringFromEnv,
  visionModel: optionalStringFromEnv,
  visionMaxImageBytes: z.coerce.number().int().positive().default(8 * 1024 * 1024),
  openaiApiKey: optionalStringFromEnv,
  notionToken: optionalStringFromEnv,
  notionParentPageId: optionalStringFromEnv,
  notionDatabaseId: optionalStringFromEnv,
  maxChannelConcurrency: z.coerce.number().int().positive().default(3),
  maxMessagesPerRun: z.coerce.number().int().positive().default(5000),
  enableNotionExport: booleanFromEnv.default(false)
});

function collectRawConfig() {
  return {
    nodeEnv: process.env.NODE_ENV,
    discordBotToken: process.env.DISCORD_BOT_TOKEN,
    discordGuildId: process.env.DISCORD_GUILD_ID,
    databaseUrl: process.env.DATABASE_URL,
    attachmentsDir: process.env.ATTACHMENTS_DIR,
    attachmentMaxBytes: process.env.ATTACHMENT_MAX_BYTES,
    modelProvider: process.env.MODEL_PROVIDER,
    embeddingModel: process.env.EMBEDDING_MODEL,
    extractionModel: process.env.EXTRACTION_MODEL,
    visionModel: process.env.VISION_MODEL,
    visionMaxImageBytes: process.env.VISION_MAX_IMAGE_BYTES,
    openaiApiKey: process.env.OPENAI_API_KEY,
    notionToken: process.env.NOTION_TOKEN,
    notionParentPageId: process.env.NOTION_PARENT_PAGE_ID,
    notionDatabaseId: process.env.NOTION_DATABASE_ID,
    maxChannelConcurrency: process.env.MAX_CHANNEL_CONCURRENCY,
    maxMessagesPerRun: process.env.MAX_MESSAGES_PER_RUN,
    enableNotionExport: process.env.ENABLE_NOTION_EXPORT
  };
}

export function loadConfig(options = {}) {
  const { strict = true, require = [] } = options;
  const parsed = configSchema.safeParse(collectRawConfig());

  const errors = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
  const config = parsed.success ? parsed.data : null;

  if (config) {
    for (const key of require) {
      if (!config[key]) {
        errors.push(`${fieldLabels[key] ?? key} is required`);
      }
    }
  }

  if (strict) {
    if (errors.length > 0) {
      throw new Error(`Invalid configuration:\n${errors.join("\n")}`);
    }

    return {
      config,
      errors: []
    };
  }

  return {
    config,
    errors
  };
}
