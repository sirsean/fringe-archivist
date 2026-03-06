import { EXTRACTION_PROMPT_VERSION } from "./constants.js";
import { createOpenAIExtractionProvider } from "./providers/openai.js";
import { extractWithLocalHeuristicProvider } from "./providers/local-heuristic.js";

export function createExtractionProvider(config, options = {}) {
  const providerName = config.modelProvider ?? "local";

  if (providerName === "openai") {
    if (config.openaiApiKey) {
      return createOpenAIExtractionProvider({
        apiKey: config.openaiApiKey,
        model: config.extractionModel,
        client: options.client,
        logger: options.logger
      });
    }

    options.logger?.warn("MODEL_PROVIDER=openai but OPENAI_API_KEY is missing; falling back to local-heuristic");
  }

  if (providerName === "local" || providerName === "heuristic" || providerName === "stub" || providerName === "openai") {
    return {
      name: "local-heuristic",
      model: "local-heuristic",
      promptVersion: EXTRACTION_PROMPT_VERSION,
      smokeTestSummary() {
        return {
          provider: "local-heuristic",
          model: "local-heuristic",
          promptVersion: EXTRACTION_PROMPT_VERSION,
          fallbackActive: providerName === "openai"
        };
      },
      extract: extractWithLocalHeuristicProvider
    };
  }

  throw new Error(
    `Unsupported extraction provider "${providerName}". ` +
      `Supported providers are: openai, local, heuristic, stub.`
  );
}
