import fs from "node:fs/promises";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { ATTACHMENT_VISION_PROMPT_VERSION } from "../constants.js";
import { validateAttachmentVisionResult } from "../schema.js";
import { sleep } from "../../../shared/sleep.js";

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 750;

const openAIAttachmentVisionSchema = z.object({
  isInteresting: z.boolean(),
  interestingScore: z.number().min(0).max(1),
  artifactType: z
    .enum(["poster", "flyer", "zine", "cover", "logo", "screenshot", "photo", "illustration", "document", "other"])
    .nullable()
    .default(null),
  summary: z.string().min(1).nullable().default(null),
  labels: z.array(z.string().min(1)).max(8).default([]),
  rationale: z.string().min(1)
});

function isRetryableOpenAIError(error) {
  const status = error?.status;

  return (
    status === 408 ||
    status === 409 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    error?.name === "APIConnectionError" ||
    error?.name === "APIConnectionTimeoutError" ||
    error?.name === "InternalServerError" ||
    error?.name === "RateLimitError"
  );
}

function computeDelayMs(attempt) {
  return BASE_DELAY_MS * 2 ** attempt;
}

async function withRetries(operation, logger) {
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (attempt === MAX_RETRIES || !isRetryableOpenAIError(error)) {
        throw error;
      }

      const delayMs = computeDelayMs(attempt);
      logger?.warn(`OpenAI vision attempt ${attempt + 1} failed with ${error.name ?? "error"}; retrying in ${delayMs}ms`);
      await sleep(delayMs);
    }
  }

  throw lastError;
}

function buildPrompt(attachment) {
  return [
    "You are triaging Discord image attachments for project archaeology.",
    "Your job is not to decide whether an image is cool, well-made, or aesthetically interesting.",
    "Mark images as interesting only when they provide concrete evidence of a project, release, event, brand, work-in-progress, publication, design asset, or community artifact relevant to this Discord server.",
    "Strong interesting examples: posters, flyers, zines, covers, merch mockups, logos, insignia, screenshots of websites or announcements, event graphics, photographed print proofs, documents exported as images, concept sheets, or artwork clearly being shared as project work.",
    "Weak or usually uninteresting examples: generic cool art with no project context, moodboards, inspiration images, memes, reaction images, selfies, unrelated photos, software UI, and casual screenshots without project evidence.",
    "A standalone illustration or photo is interesting only if the image or message context indicates it is being presented as a project artifact, draft, asset, commission, publication component, or branded/community work.",
    "Do not mark an image interesting merely because the message includes a generative prompt, bot metadata, 'Upscaled by' credit, variation grid, remix credit, or other AI-generation trace.",
    "In Midjourney/bot/sandbox/art-share threads, default to uninteresting unless the message explicitly ties the image to a named project, release, event, commission, merch item, publication, campaign, or concrete work-in-progress.",
    "Generic concept art, character explorations, environment renders, style tests, and standalone beautiful images are uninteresting unless the surrounding message makes their project role explicit.",
    "Screenshots of social posts are interesting only when they preserve concrete project evidence such as an announcement, promo asset, publication, product, schedule, branded artifact, or explicit attribution to server work.",
    "If the channel is mostly social, memes, or general chat, require stronger evidence before marking an image interesting.",
    "Prefer false negatives over false positives.",
    "Use lower interesting scores for ambiguous cases. Scores above 0.8 should be reserved for clear project evidence.",
    "If evidence is limited to channel tone or aesthetic polish, mark the image uninteresting.",
    "Do not infer facts that are not visible or supported by the message context.",
    "",
    "Attachment context:",
    JSON.stringify(
      {
        messageId: attachment.messageId,
        attachmentId: attachment.attachmentId,
        filename: attachment.filename,
        contentType: attachment.blobContentType ?? attachment.attachmentContentType,
        channelName: attachment.channelName,
        threadName: attachment.threadName,
        messageTimestamp: attachment.messageTimestamp,
        messageContentNormalized: attachment.messageContentNormalized?.slice(0, 600) ?? null
      },
      null,
      2
    )
  ].join("\n");
}

function toDataUrl(buffer, contentType) {
  return `data:${contentType};base64,${buffer.toString("base64")}`;
}

function normalizeParsedResult(payload) {
  return {
    ...payload,
    labels: [...new Set((payload.labels ?? []).map((label) => label.trim()).filter(Boolean))]
  };
}

export function createOpenAIVisionProvider(options) {
  const model = options.model ?? "gpt-5-mini";
  const client =
    options.client ??
    new OpenAI({
      apiKey: options.apiKey
    });

  return {
    name: "openai",
    model,
    promptVersion: ATTACHMENT_VISION_PROMPT_VERSION,
    async scoreAttachment(attachment) {
      const contentType = attachment.blobContentType ?? attachment.attachmentContentType ?? "image/jpeg";
      const buffer = await fs.readFile(attachment.storagePath);

      const response = await withRetries(
        () =>
          client.responses.parse({
            model,
            input: [
              {
                role: "user",
                content: [
                  {
                    type: "input_text",
                    text: buildPrompt(attachment)
                  },
                  {
                    type: "input_image",
                    image_url: toDataUrl(buffer, contentType),
                    detail: "low"
                  }
                ]
              }
            ],
            text: {
              format: zodTextFormat(openAIAttachmentVisionSchema, "discord_attachment_triage")
            }
          }),
        options.logger
      );

      if (!response.output_parsed) {
        throw new Error("OpenAI response did not contain parsed structured output");
      }

      const parsed = validateAttachmentVisionResult(normalizeParsedResult(response.output_parsed));

      return {
        ...parsed,
        responseId: response.id ?? null,
        usage: {
          inputTokens: response.usage?.input_tokens ?? null,
          outputTokens: response.usage?.output_tokens ?? null
        }
      };
    }
  };
}
