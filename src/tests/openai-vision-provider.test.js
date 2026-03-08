import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenAIVisionProvider } from "../analysis/vision/providers/openai.js";
import { createVisionProvider } from "../analysis/vision/provider.js";

describe("vision providers", () => {
  let tempDirectory = null;

  afterEach(async () => {
    vi.restoreAllMocks();

    if (tempDirectory) {
      await fs.rm(tempDirectory, { recursive: true, force: true });
      tempDirectory = null;
    }
  });

  it("falls back to a local heuristic provider when OpenAI config is missing", async () => {
    const logger = {
      warn: vi.fn()
    };

    const provider = createVisionProvider(
      {
        modelProvider: "openai",
        openaiApiKey: undefined
      },
      { logger }
    );

    const result = await provider.scoreAttachment({
      filename: "poster-mockup.png"
    });

    expect(provider.name).toBe("local-heuristic");
    expect(result.isInteresting).toBe(true);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("parses OpenAI vision responses and preserves response metadata", async () => {
    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "fringe-vision-"));
    const imagePath = path.join(tempDirectory, "poster.png");
    await fs.writeFile(imagePath, Buffer.from("fake-image"));

    const client = {
      responses: {
        parse: vi.fn().mockResolvedValue({
          id: "resp_vision_123",
          output_parsed: {
            isInteresting: true,
            interestingScore: 0.91,
            artifactType: "poster",
            summary: "A text-heavy event poster.",
            labels: ["poster", "event"],
            rationale: "The image contains a designed promotional graphic."
          },
          usage: {
            input_tokens: 120,
            output_tokens: 28
          }
        })
      }
    };

    const provider = createOpenAIVisionProvider({
      apiKey: "test-key",
      model: "gpt-5-mini",
      client
    });

    const result = await provider.scoreAttachment({
      messageId: "m-1",
      attachmentId: "att-1",
      filename: "poster.png",
      storagePath: imagePath,
      blobContentType: "image/png",
      channelName: "artifacts",
      threadName: null,
      messageTimestamp: "2026-03-06T00:00:00.000Z",
      messageContentNormalized: "poster draft for the screening"
    });

    expect(client.responses.parse).toHaveBeenCalledOnce();
    const request = client.responses.parse.mock.calls[0][0];
    const promptText = request.input[0].content[0].text;

    expect(promptText).toContain("Your job is not to decide whether an image is cool");
    expect(promptText).toContain("Prefer false negatives over false positives.");
    expect(promptText).toContain("If the channel is mostly social, memes, or general chat");
    expect(result).toMatchObject({
      isInteresting: true,
      interestingScore: 0.91,
      artifactType: "poster",
      responseId: "resp_vision_123",
      usage: {
        inputTokens: 120,
        outputTokens: 28
      }
    });
  });
});
