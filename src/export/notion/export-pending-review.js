import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { buildNotionDatabasePayload, buildNotionProjectBlocks, buildNotionProjectProperties } from "./format.js";
import { buildNotionAttachmentImageBlock } from "./format.js";
import { NotionClient, extractPlainTextProperty, normalizeNotionId } from "./client.js";
import {
  listNotionExportStates,
  recordNotionExportFailure,
  upsertNotionExportSuccess
} from "../../db/notion-export-state-store.js";
import { loadProjectForExportById } from "../../db/review-export-store.js";
import { countProjectCandidates, listProjectCandidates } from "../../db/review-store.js";

const PENDING_REVIEW_PAGE_TITLE = "Pending Review";
const PENDING_REVIEW_DATABASE_TITLE = "Pending Review Projects";
const NOTION_EXPORT_BATCH_SIZE = 25;
const NOTION_DIRECT_UPLOAD_LIMIT_BYTES = 20 * 1024 * 1024;
const NOTION_EXPORT_CONTENT_VERSION = "2026-03-18-2";

function guessContentType(attachment) {
  const contentType = attachment.contentType ?? null;

  if (contentType?.startsWith("image/")) {
    return contentType;
  }

  const filename = (attachment.filename ?? "").toLowerCase();

  if (filename.endsWith(".png")) {
    return "image/png";
  }

  if (filename.endsWith(".gif")) {
    return "image/gif";
  }

  if (filename.endsWith(".webp")) {
    return "image/webp";
  }

  if (filename.endsWith(".bmp")) {
    return "image/bmp";
  }

  return "image/jpeg";
}

async function buildAttachmentImageBlocks(client, project, logger) {
  const attachments = project.interestingAttachments ?? [];
  const blocks = [];
  let hadUploadFailure = false;

  for (const attachment of attachments) {
    if (!attachment.storagePath) {
      continue;
    }

    const contentType = guessContentType(attachment);

    if (!contentType.startsWith("image/")) {
      continue;
    }

    let stat;

    try {
      stat = await fs.stat(attachment.storagePath);
    } catch (error) {
      logger?.warn(
        `unable to stat attachment for Notion upload (${attachment.storagePath}): ${error instanceof Error ? error.message : String(error)}`
      );
      continue;
    }

    if (stat.size > NOTION_DIRECT_UPLOAD_LIMIT_BYTES) {
      logger?.warn(
        `skipping Notion image upload for ${attachment.filename ?? attachment.storagePath} because it exceeds 20 MB`
      );
      continue;
    }

    try {
      const buffer = await fs.readFile(attachment.storagePath);
      const upload = await client.uploadFile({
        filename: attachment.filename ?? "image",
        contentType,
        buffer
      });

      blocks.push(buildNotionAttachmentImageBlock(attachment, upload.id));
    } catch (error) {
      hadUploadFailure = true;
      logger?.warn(
        `skipping Notion image upload for ${attachment.filename ?? attachment.storagePath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return {
    blocks,
    hadUploadFailure
  };
}

async function findChildByTitle(client, parentPageId, childType, title) {
  const children = await client.listBlockChildren(parentPageId);

  return (
    children.find((child) => child.type === childType && child[childType]?.title === title) ?? null
  );
}

async function ensurePendingReviewPage(client, parentPageId) {
  const existingPage = await findChildByTitle(client, parentPageId, "child_page", PENDING_REVIEW_PAGE_TITLE);

  if (existingPage) {
    return existingPage.id;
  }

  const createdPage = await client.createPage(parentPageId, PENDING_REVIEW_PAGE_TITLE);
  return createdPage.id;
}

async function ensurePendingReviewDatabase(client, parentPageId, databaseId, logger) {
  if (databaseId) {
    return normalizeNotionId(databaseId);
  }

  const pendingReviewPageId = await ensurePendingReviewPage(client, parentPageId);
  const existingDatabase = await findChildByTitle(
    client,
    pendingReviewPageId,
    "child_database",
    PENDING_REVIEW_DATABASE_TITLE
  );

  if (existingDatabase) {
    logger?.info(`using existing Notion database ${existingDatabase.id}`);
    return existingDatabase.id;
  }

  const createdDatabase = await client.createDatabase(
    buildNotionDatabasePayload({
      parentPageId: pendingReviewPageId,
      databaseTitle: PENDING_REVIEW_DATABASE_TITLE
    })
  );

  logger?.info(`created Notion database ${createdDatabase.id}; save it as NOTION_DATABASE_ID for future runs`);
  return createdDatabase.id;
}

async function buildExistingPageMap(client, databaseId, logger) {
  const pages = await client.queryAllDatabasePages(databaseId);
  const pageMap = new Map();

  for (const page of pages) {
    const candidateId = extractPlainTextProperty(page, "Candidate ID");

    if (candidateId) {
      pageMap.set(candidateId, page.id);
    }
  }

  logger?.info(`indexed ${pageMap.size} existing Notion rows by Candidate ID`);
  return pageMap;
}

function loadProjectBatchForNotion(db, options = {}) {
  const candidateRows = listProjectCandidates(db, {
    status: options.status ?? "pending",
    limit: options.limit ?? NOTION_EXPORT_BATCH_SIZE,
    offset: options.offset ?? 0
  });

  return candidateRows.map((candidate) => loadProjectForExportById(db, candidate.id)).filter(Boolean);
}

function buildProjectContentHash(project) {
  const payload = {
    version: NOTION_EXPORT_CONTENT_VERSION,
    project: {
      id: project.id,
      canonicalName: project.canonicalName ?? null,
      summary: project.summary ?? null,
      confidence: project.confidence ?? null,
      status: project.status ?? null,
      firstSeenAt: project.firstSeenAt ?? null,
      lastSeenAt: project.lastSeenAt ?? null,
      categories: project.categories ?? [],
      people: project.people ?? [],
      notes: project.notes ?? null,
      reviewNotes: project.reviewNotes ?? null,
      timelineEvents: (project.timelineEvents ?? []).map((event) => ({
        date: event.date ?? null,
        description: event.description ?? null
      })),
      evidence: (project.evidence ?? []).map((row) => ({
        messageId: row.messageId ?? null,
        excerpt: row.excerpt ?? null,
        timestamp: row.timestamp ?? null,
        channelName: row.channelName ?? null,
        threadName: row.threadName ?? null,
        discordUrl: row.discordUrl ?? null
      })),
      links: (project.links ?? []).map((link) => ({
        role: link.role ?? null,
        url: link.url ?? null
      })),
      sourceUnits: (project.sourceUnits ?? []).map((unit) => ({
        id: unit.id ?? null,
        channelName: unit.channelName ?? null,
        threadName: unit.threadName ?? null,
        startTime: unit.startTime ?? null,
        endTime: unit.endTime ?? null,
        discordUrl: unit.discordUrl ?? null
      })),
      interestingAttachments: (project.interestingAttachments ?? []).map((attachment) => ({
        attachmentId: attachment.attachmentId ?? null,
        filename: attachment.filename ?? null,
        contentType: attachment.contentType ?? null,
        summary: attachment.summary ?? null,
        sourceUrl: attachment.sourceUrl ?? null,
        storagePath: attachment.storagePath ?? null
      }))
    }
  };

  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export async function exportProjectsToNotion(db, config, options = {}) {
  const logger = options.logger;
  const client = new NotionClient({
    token: config.notionToken,
    logger,
    fetch: options.fetch
  });
  const status = options.status ?? "pending";
  const totalAvailable = countProjectCandidates(db, { status });
  const totalToExport =
    typeof options.limit === "number" ? Math.min(totalAvailable, Math.max(options.limit, 0)) : totalAvailable;

  if (totalToExport === 0) {
    logger?.info(`no ${status} projects to export to Notion`);
    return {
      databaseId: config.notionDatabaseId ?? null,
      created: 0,
      updated: 0,
      exported: 0,
      skipped: 0,
      failed: 0
    };
  }

  logger?.info(`starting Notion export for ${totalToExport} ${status} projects`);
  const databaseId = await ensurePendingReviewDatabase(
    client,
    config.notionParentPageId,
    config.notionDatabaseId,
    logger
  );
  const syncStates = listNotionExportStates(db, databaseId);
  const syncStateByProjectId = new Map(syncStates.map((state) => [state.projectCandidateId, state]));
  const existingPages = new Map(
    syncStates.filter((state) => state.notionPageId).map((state) => [state.projectCandidateId, state.notionPageId])
  );
  let remotePageIndexLoaded = false;
  const syncedAt = new Date().toISOString();
  let created = 0;
  let updated = 0;
  let exported = 0;
  let failed = 0;
  let skipped = 0;

  logger?.info(`loaded ${syncStates.length} local Notion sync state rows`);

  async function ensureExistingPageIndex() {
    if (remotePageIndexLoaded) {
      return;
    }

    const remoteExistingPages = await buildExistingPageMap(client, databaseId, logger);

    for (const [projectId, pageId] of remoteExistingPages.entries()) {
      if (!existingPages.has(projectId)) {
        existingPages.set(projectId, pageId);
      }
    }

    remotePageIndexLoaded = true;
  }

  for (let offset = 0; offset < totalToExport; offset += NOTION_EXPORT_BATCH_SIZE) {
    const remaining = totalToExport - offset;
    const batchLimit = Math.min(NOTION_EXPORT_BATCH_SIZE, remaining);
    const projects = loadProjectBatchForNotion(db, {
      status,
      limit: batchLimit,
      offset
    });

    logger?.info(
      `loaded Notion export batch ${Math.floor(offset / NOTION_EXPORT_BATCH_SIZE) + 1} (${projects.length} projects, offset=${offset})`
    );

    for (const project of projects) {
      const contentHash = buildProjectContentHash(project);
      const syncState = syncStateByProjectId.get(project.id) ?? null;

      if (syncState?.notionPageId && syncState.contentHash === contentHash) {
        skipped += 1;
        continue;
      }

      logger?.info(`syncing Notion project ${project.id}`);
      try {
        const properties = buildNotionProjectProperties(project, { syncedAt });
        const attachmentImageResult = await buildAttachmentImageBlocks(client, project, logger);
        const blocks = buildNotionProjectBlocks(project, {
          syncedAt,
          attachmentImageBlocks: attachmentImageResult.blocks
        });
        let pageId = syncState?.notionPageId ?? existingPages.get(project.id);

        if (!pageId) {
          await ensureExistingPageIndex();
          pageId = existingPages.get(project.id) ?? null;
        }

        if (pageId) {
          await client.updatePage(pageId, properties);
          await client.replaceBlockChildren(pageId, blocks);
          updated += 1;
        } else {
          const createdPage = await client.createDatabasePage(databaseId, properties);
          await client.replaceBlockChildren(createdPage.id, blocks);
          pageId = createdPage.id;
          existingPages.set(project.id, createdPage.id);
          created += 1;
        }

        const nextState = {
          databaseId,
          projectCandidateId: project.id,
          notionPageId: pageId,
          contentHash: attachmentImageResult.hadUploadFailure ? null : contentHash,
          lastSuccessAt: new Date().toISOString(),
          lastAttemptAt: new Date().toISOString()
        };

        upsertNotionExportSuccess(db, nextState);
        syncStateByProjectId.set(project.id, {
          ...nextState,
          lastError: null,
          failureCount: 0
        });
        existingPages.set(project.id, pageId);
        exported += 1;
      } catch (error) {
        failed += 1;
        recordNotionExportFailure(db, {
          databaseId,
          projectCandidateId: project.id,
          notionPageId: syncState?.notionPageId ?? existingPages.get(project.id) ?? null,
          lastError: error instanceof Error ? error.message : String(error)
        });
        logger?.warn(
          `failed to sync Notion project ${project.id}: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  }

  logger?.info(
    `Notion export complete for ${status} projects (exported=${exported}, skipped=${skipped}, failed=${failed}, created=${created}, updated=${updated}, database=${databaseId})`
  );

  return {
    databaseId,
    created,
    updated,
    exported,
    skipped,
    failed
  };
}
