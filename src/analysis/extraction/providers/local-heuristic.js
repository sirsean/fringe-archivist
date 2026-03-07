import { validateExtractedProject } from "../schema.js";

const CATEGORY_PATTERNS = [
  { category: "marketing", patterns: ["campaign", "poster", "press", "trailer", "teaser", "newsletter"] },
  { category: "event", patterns: ["event", "screening", "showcase", "launch party"] },
  { category: "website", patterns: ["website", "site", "landing page"] },
  { category: "partnership", patterns: ["partner", "partnership", "collab", "collaboration"] },
  { category: "merch", patterns: ["merch", "shirt", "poster"] },
  { category: "release", patterns: ["launch", "release", "ship", "shipping", "announce"] }
];

function toTitleCase(value) {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function inferProjectName(unit) {
  if (unit.threadName) {
    return toTitleCase(unit.threadName);
  }

  const firstTopTerm = unit.topTerms[0]?.term;

  if (firstTopTerm) {
    return toTitleCase(`${firstTopTerm} project`);
  }

  const firstMessage = unit.representativeMessages[0]?.contentNormalized;

  if (!firstMessage) {
    return "Untitled Project";
  }

  return toTitleCase(firstMessage.split(/\s+/).slice(0, 4).join(" "));
}

function inferCategories(unit) {
  const haystack = [
    unit.channelName,
    unit.threadName,
    ...unit.representativeMessages.map((message) => message.contentNormalized)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const categories = new Set();

  for (const entry of CATEGORY_PATTERNS) {
    if (entry.patterns.some((pattern) => haystack.includes(pattern))) {
      categories.add(entry.category);
    }
  }

  if (unit.linkCount > 0) {
    categories.add("website");
  }

  return [...categories];
}

function inferArtifacts(unit) {
  const attachmentArtifacts = (unit.interestingAttachments ?? []).slice(0, 3).map((attachment) => ({
    type: attachment.artifactType ?? "image",
    label: attachment.filename ?? attachment.summary ?? "interesting attachment",
    url: attachment.sourceUrl
  }));

  const linkArtifacts = unit.links.slice(0, 5).map((link) => ({
    type: link.domain?.includes("docs") ? "document" : "website",
    label: link.domain ?? "linked artifact",
    url: link.url
  }));

  return [...attachmentArtifacts, ...linkArtifacts];
}

function inferTimeline(unit) {
  const events = [];

  if (unit.representativeMessages[0]) {
    events.push({
      date: unit.representativeMessages[0].timestamp.slice(0, 10),
      description: unit.representativeMessages[0].contentNormalized.slice(0, 140)
    });
  }

  const lastMessage = unit.representativeMessages[unit.representativeMessages.length - 1];

  if (lastMessage && lastMessage.id !== unit.representativeMessages[0]?.id) {
    events.push({
      date: lastMessage.timestamp.slice(0, 10),
      description: lastMessage.contentNormalized.slice(0, 140)
    });
  }

  return events;
}

function inferSummary(unit, projectName, categories) {
  const parts = [
    `${projectName} emerged in ${unit.threadName ? `thread ${unit.threadName}` : `channel ${unit.channelName}`}.`,
    unit.linkCount > 0 || unit.attachmentCount > 0
      ? `The discussion includes ${unit.linkCount} links and ${unit.attachmentCount} attachments.`
      : "The discussion shows coordinated project planning.",
    unit.interestingAttachmentCount > 0
      ? `${unit.interestingAttachmentCount} attachments were flagged as potentially interesting visual artifacts.`
      : null,
    categories.length > 0 ? `Likely categories: ${categories.join(", ")}.` : null
  ].filter(Boolean);

  return parts.join(" ");
}

function normalizeConfidence(score) {
  const normalized = 0.3 + Math.min(score, 20) / 30;
  return Math.max(0.3, Math.min(0.95, Math.round(normalized * 100) / 100));
}

function buildNotes(unit) {
  const notes = [];

  if (!unit.threadName) {
    notes.push("Project name inferred from channel-window content.");
  }

  if (unit.daysSpanned <= 1) {
    notes.push("Discussion is currently bounded to a single day.");
  }

  return notes.length > 0 ? notes.join(" ") : null;
}

export async function extractWithLocalHeuristicProvider(unit) {
  if (!unit.eligibleForExtraction) {
    return validateExtractedProject({
      isProject: false,
      projectName: null,
      alternateNames: [],
      summary: null,
      categories: [],
      people: [],
      artifacts: [],
      timelineEvents: [],
      evidenceMessageIds: [],
      confidence: 0.05,
      notes: "Unit was not marked eligible for extraction."
    });
  }

  const projectName = inferProjectName(unit);
  const categories = inferCategories(unit);
  const evidenceMessageIds = unit.representativeMessages.map((message) => message.id);

  return validateExtractedProject({
    isProject: true,
    projectName,
    alternateNames: [],
    summary: inferSummary(unit, projectName, categories),
    categories,
    people: unit.people.slice(0, 8),
    artifacts: inferArtifacts(unit),
    timelineEvents: inferTimeline(unit),
    evidenceMessageIds,
    confidence: normalizeConfidence(unit.heuristicScore),
    notes: buildNotes(unit)
  });
}
