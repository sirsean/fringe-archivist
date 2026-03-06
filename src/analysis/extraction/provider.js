import { createOpenAIExtractionProvider } from "./providers/openai.js";
import { extractWithLocalHeuristicProvider } from "./providers/local-heuristic.js";

export function createExtractionProvider(config, options = {}) {
  const providerName = config.modelProvider ?? "local";

  if (providerName === "openai") {
    if (config.openaiApiKey) {
      return createOpenAIExtractionProvider({
        apiKey: config.openaiApiKey,
        model: config.extractionModel,
        client: options.client
      });
    }

    options.logger?.warn("MODEL_PROVIDER=openai but OPENAI_API_KEY is missing; falling back to local-heuristic");
  }

  if (providerName === "local" || providerName === "heuristic" || providerName === "stub" || providerName === "openai") {
    return {
      name: "local-heuristic",
      extract: extractWithLocalHeuristicProvider
    };
  }

  throw new Error(
    `Unsupported extraction provider "${providerName}". ` +
      `Supported providers are: openai, local, heuristic, stub.`
  );
}
