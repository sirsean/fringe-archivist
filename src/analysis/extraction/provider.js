import { extractWithLocalHeuristicProvider } from "./providers/local-heuristic.js";

export function createExtractionProvider(config) {
  const providerName = config.modelProvider ?? "local";

  if (providerName === "local" || providerName === "heuristic" || providerName === "stub") {
    return {
      name: "local-heuristic",
      extract: extractWithLocalHeuristicProvider
    };
  }

  throw new Error(
    `Unsupported extraction provider "${providerName}". ` +
      `Only local/heuristic extraction is implemented so far.`
  );
}
