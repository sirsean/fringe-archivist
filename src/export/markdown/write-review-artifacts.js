import fs from "node:fs";
import path from "node:path";
import { renderProjectMarkdown } from "./render-project.js";
import { buildMergeSuggestions, buildProjectsCsv } from "./review-artifact-data.js";

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function uniqueProjectFileName(project, usedNames) {
  const base = slugify(project.canonicalName || project.id) || "project";
  let candidate = `${base}.md`;

  if (!usedNames.has(candidate)) {
    usedNames.add(candidate);
    return candidate;
  }

  const suffix = slugify(project.id).slice(-24) || "candidate";
  candidate = `${base}-${suffix}.md`;
  usedNames.add(candidate);
  return candidate;
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function resetMarkdownDirectory(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

export function writeReviewArtifacts(projects, outputDir) {
  const projectsDir = path.join(outputDir, "projects");
  ensureDir(outputDir);
  resetMarkdownDirectory(projectsDir);

  const projectsJson = projects.map((project) => ({
    id: project.id,
    canonicalName: project.canonicalName,
    summary: project.summary,
    confidence: project.confidence,
    status: project.status,
    firstSeenAt: project.firstSeenAt,
    lastSeenAt: project.lastSeenAt,
    categories: project.categories,
    people: project.people,
    alternateNames: project.alternateNames,
    timelineEvents: project.timelineEvents,
    sourceUnitIds: project.sourceUnitIds,
    evidence: project.evidence,
    links: project.links,
    interestingAttachments: project.interestingAttachments,
    notes: project.notes,
    reviewNotes: project.reviewNotes,
    reviewedAt: project.reviewedAt
  }));

  const reviewQueue = projects
    .filter((project) => project.status === "pending")
    .map((project) => ({
      id: project.id,
      canonicalName: project.canonicalName,
      confidence: project.confidence,
      firstSeenAt: project.firstSeenAt,
      lastSeenAt: project.lastSeenAt,
      categories: project.categories,
      people: project.people,
      reviewNotes: project.reviewNotes,
      evidenceCount: project.evidence.length,
      sourceCount: project.sourceUnits.length,
      interestingAttachmentCount: project.interestingAttachments.length
    }));
  const mergeSuggestions = buildMergeSuggestions(projects);
  const csv = buildProjectsCsv(projects);
  const usedNames = new Set();

  fs.writeFileSync(path.join(outputDir, "projects.json"), `${JSON.stringify(projectsJson, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "review_queue.json"), `${JSON.stringify(reviewQueue, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "merge_suggestions.json"), `${JSON.stringify(mergeSuggestions, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "projects.csv"), csv);

  for (const project of projects) {
    const fileName = uniqueProjectFileName(project, usedNames);
    fs.writeFileSync(path.join(projectsDir, fileName), renderProjectMarkdown(project));
  }

  return {
    outputDir,
    projectsWritten: projects.length,
    mergeSuggestionsWritten: mergeSuggestions.length
  };
}
