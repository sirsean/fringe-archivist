import { validateAttachmentVisionResult } from "../schema.js";

const INTERESTING_FILENAME_PATTERNS = [
  "poster",
  "cover",
  "zine",
  "flyer",
  "logo",
  "mockup",
  "merch",
  "ad",
  "promo",
  "banner"
];

function inferArtifactType(filename) {
  const value = filename.toLowerCase();

  if (value.includes("poster")) {
    return "poster";
  }

  if (value.includes("flyer")) {
    return "flyer";
  }

  if (value.includes("zine")) {
    return "zine";
  }

  if (value.includes("cover")) {
    return "cover";
  }

  if (value.includes("logo")) {
    return "logo";
  }

  return "other";
}

export async function scoreWithLocalHeuristicProvider(attachment) {
  const filename = (attachment.filename ?? "").toLowerCase();
  const isInteresting = INTERESTING_FILENAME_PATTERNS.some((pattern) => filename.includes(pattern));

  return validateAttachmentVisionResult({
    isInteresting,
    interestingScore: isInteresting ? 0.7 : 0.15,
    artifactType: inferArtifactType(filename),
    summary: isInteresting ? `Filename suggests a project artifact: ${attachment.filename}` : null,
    labels: isInteresting ? [inferArtifactType(filename)] : [],
    rationale: isInteresting
      ? "Local heuristic matched a project-artifact filename pattern."
      : "Local heuristic did not find any artifact-oriented filename pattern."
  });
}
