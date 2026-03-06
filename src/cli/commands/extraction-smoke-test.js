import { createExtractionProvider } from "../../analysis/extraction/provider.js";
import { loadConfig } from "../../config/index.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "extract:smoke-test" });

export async function runExtractionSmokeTest() {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  const provider = createExtractionProvider(config, { logger });
  const summary = provider.smokeTestSummary?.() ?? {
    provider: provider.name,
    model: provider.model ?? provider.name,
    promptVersion: provider.promptVersion ?? "unknown",
    fallbackActive: false
  };

  logger.info(
    `provider=${summary.provider} model=${summary.model} ` +
      `promptVersion=${summary.promptVersion} fallbackActive=${summary.fallbackActive}`
  );
}
