import { describe, expect, it, vi } from "vitest";
import { createExtractionProvider } from "../analysis/extraction/provider.js";
import { createOpenAIExtractionProvider } from "../analysis/extraction/providers/openai.js";

function buildUnit() {
  return {
    id: "thread:thread-1",
    unitType: "thread",
    channelName: "projects",
    threadName: "launch-week",
    startTime: "2026-03-06T00:00:00.000Z",
    endTime: "2026-03-07T00:00:00.000Z",
    messageCount: 2,
    authorCount: 2,
    linkCount: 1,
    attachmentCount: 1,
    reactionScore: 8,
    daysSpanned: 2,
    heuristicScore: 21.67,
    topTerms: [{ term: "launch", count: 2 }],
    people: ["Alice", "Bob"],
    links: [{ url: "https://example.com", domain: "example.com" }],
    representativeMessages: [
      {
        id: "m-1",
        timestamp: "2026-03-06T00:00:00.000Z",
        authorName: "Alice",
        contentNormalized: "launch website teaser https://example.com",
        reactionCount: 5,
        attachmentCount: 0,
        linkCount: 1,
        hasEmbed: true
      }
    ],
    eligibleForExtraction: true
  };
}

describe("createExtractionProvider", () => {
  it("falls back to local-heuristic when openai is selected without an api key", () => {
    const warn = vi.fn();
    const provider = createExtractionProvider(
      {
        modelProvider: "openai",
        extractionModel: "gpt-4o-mini"
      },
      {
        logger: { warn }
      }
    );

    expect(provider.name).toBe("local-heuristic");
    expect(provider.smokeTestSummary().fallbackActive).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("createOpenAIExtractionProvider", () => {
  it("uses parsed structured output from the openai client", async () => {
    const client = {
      responses: {
        parse: vi.fn().mockResolvedValue({
          output_parsed: {
            isProject: true,
            projectName: "Launch Week",
            alternateNames: [],
            summary: "Launch Week emerged in thread launch-week.",
            categories: ["marketing", "website"],
            people: ["Alice", "Bob"],
            artifacts: [
              {
                type: "website",
                label: "example.com",
                url: "https://example.com"
              }
            ],
            timelineEvents: [
              {
                date: "2026-03-06",
                description: "launch website teaser https://example.com"
              }
            ],
            evidenceMessageIds: ["m-1"],
            confidence: 0.82,
            notes: null
          }
        })
      }
    };

    const provider = createOpenAIExtractionProvider({
      apiKey: "test-key",
      model: "gpt-4o-mini",
      client
    });

    const result = await provider.extract(buildUnit());

    expect(client.responses.parse).toHaveBeenCalledOnce();
    expect(result.projectName).toBe("Launch Week");
    expect(result.evidenceMessageIds).toEqual(["m-1"]);
  });

  it("retries retryable openai errors before succeeding", async () => {
    const client = {
      responses: {
        parse: vi
          .fn()
          .mockRejectedValueOnce({ name: "RateLimitError", status: 429 })
          .mockResolvedValue({
            output_parsed: {
              isProject: true,
              projectName: "Launch Week",
              alternateNames: [],
              summary: "Launch Week emerged in thread launch-week.",
              categories: [],
              people: [],
              artifacts: [],
              timelineEvents: [],
              evidenceMessageIds: ["m-1"],
              confidence: 0.7,
              notes: null
            }
          })
      }
    };

    const provider = createOpenAIExtractionProvider({
      apiKey: "test-key",
      model: "gpt-5-mini",
      client,
      logger: { warn: vi.fn() }
    });

    const result = await provider.extract(buildUnit());

    expect(client.responses.parse).toHaveBeenCalledTimes(2);
    expect(result.projectName).toBe("Launch Week");
  });

  it("repairs inconsistent project outputs before validation fails", async () => {
    const client = {
      responses: {
        parse: vi
          .fn()
          .mockResolvedValueOnce({
            output_parsed: {
              isProject: true,
              projectName: null,
              alternateNames: [],
              summary: "A sci-fi art update with a background planet iteration.",
              categories: ["art"],
              people: ["Alice"],
              artifacts: [],
              timelineEvents: [],
              evidenceMessageIds: ["m-1"],
              confidence: 0.54,
              notes: null
            }
          })
          .mockResolvedValueOnce({
            output_parsed: {
              isProject: false,
              projectName: null,
              alternateNames: [],
              summary: null,
              categories: [],
              people: [],
              artifacts: [],
              timelineEvents: [],
              evidenceMessageIds: [],
              confidence: 0.21,
              notes: "Evidence is insufficient to name a concrete project."
            }
          })
      }
    };

    const warn = vi.fn();
    const provider = createOpenAIExtractionProvider({
      apiKey: "test-key",
      model: "gpt-5-mini",
      client,
      logger: { warn }
    });

    const result = await provider.extract(buildUnit());

    expect(client.responses.parse).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      "OpenAI extraction for thread:thread-1 returned isProject=true without a grounded name or summary; requesting corrected output"
    );
    expect(result).toMatchObject({
      isProject: false,
      projectName: null,
      summary: null
    });
  });

  it("normalizes stray summary fields when the model says isProject is false", async () => {
    const client = {
      responses: {
        parse: vi.fn().mockResolvedValue({
          output_parsed: {
            isProject: false,
            projectName: "Should Be Ignored",
            alternateNames: [],
            summary: "This should not survive normalization.",
            categories: [],
            people: [],
            artifacts: [],
            timelineEvents: [],
            evidenceMessageIds: [],
            confidence: 0.19,
            notes: "Insufficient evidence."
          }
        })
      }
    };

    const provider = createOpenAIExtractionProvider({
      apiKey: "test-key",
      model: "gpt-5-mini",
      client
    });

    const result = await provider.extract(buildUnit());

    expect(result).toMatchObject({
      isProject: false,
      projectName: null,
      summary: null,
      notes: "Insufficient evidence."
    });
  });
});
