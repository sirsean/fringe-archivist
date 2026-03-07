import { ATTACHMENT_VISION_PROMPT_VERSION } from "./constants.js";
import { createOpenAIVisionProvider } from "./providers/openai.js";
import { scoreWithLocalHeuristicProvider } from "./providers/local-heuristic.js";

export function createVisionProvider(config, options = {}) {
  const providerName = config.modelProvider ?? "local";

  if (providerName === "openai") {
    if (config.openaiApiKey) {
      return createOpenAIVisionProvider({
        apiKey: config.openaiApiKey,
        model: config.visionModel ?? config.extractionModel,
        client: options.client,
        logger: options.logger
      });
    }

    options.logger?.warn("MODEL_PROVIDER=openai but OPENAI_API_KEY is missing; falling back to local-heuristic vision");
  }

  if (providerName === "local" || providerName === "heuristic" || providerName === "stub" || providerName === "openai") {
    return {
      name: "local-heuristic",
      model: "local-heuristic",
      promptVersion: ATTACHMENT_VISION_PROMPT_VERSION,
      scoreAttachment: scoreWithLocalHeuristicProvider
    };
  }

  throw new Error(
    `Unsupported vision provider "${providerName}". ` +
      `Supported providers are: openai, local, heuristic, stub.`
  );
}
