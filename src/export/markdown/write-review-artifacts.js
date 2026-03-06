import fs from "node:fs";
import path from "node:path";
import { renderProjectMarkdown } from "./render-project.js";

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function writeReviewArtifacts(projects, outputDir) {
  const projectsDir = path.join(outputDir, "projects");
  ensureDir(outputDir);
  ensureDir(projectsDir);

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
    notes: project.notes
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
      evidenceCount: project.evidence.length,
      sourceCount: project.sourceUnits.length
    }));

  fs.writeFileSync(path.join(outputDir, "projects.json"), `${JSON.stringify(projectsJson, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "review_queue.json"), `${JSON.stringify(reviewQueue, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "merge_suggestions.json"), "[]\n");

  for (const project of projects) {
    const fileName = `${slugify(project.canonicalName || project.id)}.md`;
    fs.writeFileSync(path.join(projectsDir, fileName), renderProjectMarkdown(project));
  }

  return {
    outputDir,
    projectsWritten: projects.length
  };
}
