import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { extractedProjectSchema } from "../schema.js";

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

function buildPrompt(unit) {
  return [
    "Extract a concrete project record from this Discord analysis unit.",
    "Rules:",
    "- Prefer precision over recall.",
    "- If the unit is not a real project, set isProject to false.",
    "- Do not invent names, people, dates, or artifacts.",
    "- Evidence message ids must come from representativeMessages only.",
    "- Keep the summary concise and factual.",
    "",
    "Unit:",
    JSON.stringify(
      {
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
        topTerms: unit.topTerms,
        people: unit.people,
        links: unit.links,
        representativeMessages: compactMessages(unit.representativeMessages)
      },
      null,
      2
    )
  ].join("\n");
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
    async extract(unit) {
      const response = await client.responses.parse({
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
                text: buildPrompt(unit)
              }
            ]
          }
        ],
        text: {
          format: zodTextFormat(extractedProjectSchema, "discord_project_extraction")
        }
      });

      if (!response.output_parsed) {
        throw new Error("OpenAI response did not contain parsed structured output");
      }

      return response.output_parsed;
    }
  };
}
