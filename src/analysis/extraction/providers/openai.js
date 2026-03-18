import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { EXTRACTION_PROMPT_VERSION } from "../constants.js";
import { validateExtractedProject } from "../schema.js";
import { sleep } from "../../../shared/sleep.js";

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 750;
const MAX_CONSISTENCY_REPAIRS = 1;

const openAIExtractedProjectDraftSchema = z.object({
  isProject: z.boolean(),
  projectName: z.string().min(1).nullable(),
  alternateNames: z.array(z.string().min(1)).default([]),
  summary: z.string().min(1).nullable(),
  categories: z.array(z.string().min(1)).default([]),
  people: z.array(z.string().min(1)).default([]),
  artifacts: z
    .array(
      z.object({
        type: z.string().min(1),
        label: z.string().min(1),
        url: z.string().min(1)
      })
    )
    .default([]),
  timelineEvents: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        description: z.string().min(1)
      })
    )
    .default([]),
  evidenceMessageIds: z.array(z.string().min(1)).default([]),
  confidence: z.number().min(0).max(1),
  notes: z.string().nullable().default(null)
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

function compactMessages(messages) {
  return messages.slice(0, 8).map((message) => ({
    id: message.id,
    timestamp: message.timestamp,
    authorName: message.authorName,
    contentNormalized: message.contentNormalized,
    reactionCount: message.reactionCount,
    attachmentCount: message.attachmentCount,
    linkCount: message.linkCount,
    hasEmbed: message.hasEmbed
  }));
}

function compactInterestingAttachments(attachments) {
  return attachments.slice(0, 6).map((attachment) => ({
    messageId: attachment.messageId,
    attachmentId: attachment.attachmentId,
    filename: attachment.filename,
    artifactType: attachment.artifactType,
    interestingScore: attachment.interestingScore,
    summary: attachment.summary,
    labels: attachment.labels
  }));
}

function serializeUnit(unit) {
  return {
    id: unit.id,
    unitType: unit.unitType,
    channelName: unit.channelName,
    threadName: unit.threadName,
    startTime: unit.startTime,
    endTime: unit.endTime,
    messageCount: unit.messageCount,
    authorCount: unit.authorCount,
    linkCount: unit.linkCount,
    attachmentCount: unit.attachmentCount,
    reactionScore: unit.reactionScore,
    daysSpanned: unit.daysSpanned,
    heuristicScore: unit.heuristicScore,
    interestingAttachmentCount: unit.interestingAttachmentCount,
    interestingAttachmentLabels: unit.interestingAttachmentLabels,
    topTerms: unit.topTerms,
    people: unit.people,
    links: unit.links,
    interestingAttachments: compactInterestingAttachments(unit.interestingAttachments ?? []),
    representativeMessages: compactMessages(unit.representativeMessages)
  };
}

function buildPrompt(unit) {
  return [
    "Extract a concrete project record from this Discord analysis unit.",
    "Rules:",
    "- Prefer precision over recall.",
    "- If the unit is not a real project, set isProject to false.",
    "- If you cannot identify a grounded project name from the evidence, set isProject to false.",
    "- Never return isProject=true with a blank or null projectName or summary.",
    "- Do not invent names, people, dates, or artifacts.",
    "- Evidence message ids must come from representativeMessages only.",
    "- Keep the summary concise and factual.",
    "",
    "Unit:",
    JSON.stringify(serializeUnit(unit), null, 2)
  ].join("\n");
}

function buildConsistencyRepairPrompt(unit, payload) {
  return [
    "Your previous extraction output for this Discord analysis unit was invalid.",
    "If isProject is true, both projectName and summary must be non-empty and grounded in the evidence.",
    "If the evidence is insufficient to name the project confidently, set isProject to false.",
    "Do not invent a project name just to satisfy the schema.",
    "",
    "Previous invalid output:",
    JSON.stringify(payload, null, 2),
    "",
    "Return a corrected extraction for this unit:",
    JSON.stringify(serializeUnit(unit), null, 2)
  ].join("\n");
}

function normalizeTimelineDate(value) {
  if (typeof value !== "string" || value.length === 0) {
    return value;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const leadingDate = value.match(/^(\d{4}-\d{2}-\d{2})/);

  if (leadingDate) {
    return leadingDate[1];
  }

  const parsed = new Date(value);

  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return value;
}

function normalizeParsedProject(payload) {
  const timelineEvents = (payload.timelineEvents ?? [])
    .map((event) => ({
      ...event,
      date: normalizeTimelineDate(event.date)
    }))
    .filter((event) => /^\d{4}-\d{2}-\d{2}$/.test(event.date));

  const artifacts = (payload.artifacts ?? []).filter((artifact) => {
    try {
      new URL(artifact.url);
      return true;
    } catch {
      return false;
    }
  });

  if (payload.isProject === false) {
    return {
      ...payload,
      projectName: null,
      summary: null,
      artifacts,
      timelineEvents
    };
  }

  return {
    ...payload,
    artifacts,
    timelineEvents
  };
}

function needsConsistencyRepair(payload) {
  return payload.isProject === true && (!payload.projectName || !payload.summary);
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
      logger?.warn(
        `OpenAI extraction attempt ${attempt + 1} failed with ${error.name ?? "error"}; retrying in ${delayMs}ms`
      );
      await sleep(delayMs);
    }
  }

  throw lastError;
}

async function requestParsedDraft(client, model, prompt, logger) {
  const response = await withRetries(
    () =>
      client.responses.parse({
        model,
        input: [
          {
            role: "system",
            content: [
              {
                type: "input_text",
                text: "You extract structured project candidates from Discord history."
              }
            ]
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: prompt
              }
            ]
          }
        ],
        text: {
          format: zodTextFormat(openAIExtractedProjectDraftSchema, "discord_project_extraction")
        }
      }),
    logger
  );

  if (!response.output_parsed) {
    throw new Error("OpenAI response did not contain parsed structured output");
  }

  return response.output_parsed;
}

export function createOpenAIExtractionProvider(options) {
  const model = options.model ?? "gpt-4o-mini";
  const client =
    options.client ??
    new OpenAI({
      apiKey: options.apiKey
    });

  return {
    name: "openai",
    model,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    smokeTestSummary() {
      return {
        provider: "openai",
        model,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        fallbackActive: false
      };
    },
    async extract(unit) {
      let parsedProject = normalizeParsedProject(
        await requestParsedDraft(client, model, buildPrompt(unit), options.logger)
      );

      for (let attempt = 0; attempt < MAX_CONSISTENCY_REPAIRS && needsConsistencyRepair(parsedProject); attempt += 1) {
        options.logger?.warn(
          `OpenAI extraction for ${unit.id} returned isProject=true without a grounded name or summary; requesting corrected output`
        );
        parsedProject = normalizeParsedProject(
          await requestParsedDraft(client, model, buildConsistencyRepairPrompt(unit, parsedProject), options.logger)
        );
      }

      return validateExtractedProject(parsedProject);
    }
  };
}
