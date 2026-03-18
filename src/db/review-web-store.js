import { loadAttachmentVisionScores } from "./attachment-store.js";
import { loadProjectForExportById } from "./review-export-store.js";
import { countProjectCandidates, listProjectCandidates } from "./review-store.js";

function loadSingleValue(db, sql, params = {}) {
  return db.prepare(sql).get(params).value;
}

export function loadReviewDashboard(db) {
  const messageCount = loadSingleValue(db, "SELECT count(*) AS value FROM messages");
  const channelCount = loadSingleValue(db, "SELECT count(*) AS value FROM channels");
  const threadCount = loadSingleValue(db, "SELECT count(*) AS value FROM threads");
  const projectCandidateCount = loadSingleValue(db, "SELECT count(*) AS value FROM project_candidates");
  const pendingProjectCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM project_candidates WHERE status = 'pending'"
  );
  const approvedProjectCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM project_candidates WHERE status = 'approved'"
  );
  const rejectedProjectCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM project_candidates WHERE status = 'rejected'"
  );
  const analysisUnitCount = loadSingleValue(db, "SELECT count(*) AS value FROM analysis_units");
  const eligibleUnitCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM analysis_units WHERE eligible_for_extraction = 1"
  );
  const extractedUnitCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM analysis_units WHERE extraction_status = 'extracted'"
  );
  const notProjectUnitCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM analysis_units WHERE extraction_status = 'not_project'"
  );
  const extractionErrorUnitCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM analysis_units WHERE extraction_status = 'extraction_error'"
  );
  const downloadedAttachmentCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM attachment_blobs WHERE fetch_status = 'downloaded'"
  );
  const missingAttachmentCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM attachment_blobs WHERE fetch_status = 'download_missing'"
  );
  const scoredImageCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM attachment_vision_scores WHERE status = 'scored'"
  );
  const interestingImageCount = loadSingleValue(
    db,
    "SELECT count(*) AS value FROM attachment_vision_scores WHERE status = 'scored' AND interesting = 1"
  );
  const pendingImageCount = loadSingleValue(
    db,
    `
      SELECT count(*) AS value
      FROM attachment_blobs
      LEFT JOIN attachment_vision_scores
        ON attachment_vision_scores.message_id = attachment_blobs.message_id
        AND attachment_vision_scores.attachment_id = attachment_blobs.attachment_id
      WHERE attachment_blobs.fetch_status = 'downloaded'
        AND (
          attachment_vision_scores.status IS NULL
          OR attachment_vision_scores.status = 'pending'
        )
    `
  );
  const promptVersions = db
    .prepare(`
      SELECT
        coalesce(prompt_version, 'unknown') AS promptVersion,
        count(*) AS count
      FROM attachment_vision_scores
      GROUP BY coalesce(prompt_version, 'unknown')
      ORDER BY count DESC, promptVersion
    `)
    .all();
  const syncStatuses = db
    .prepare(`
      SELECT
        status,
        count(*) AS count
      FROM sync_state
      GROUP BY status
      ORDER BY count DESC, status
    `)
    .all();

  return {
    archive: {
      messages: messageCount,
      channels: channelCount,
      threads: threadCount,
      attachmentsDownloaded: downloadedAttachmentCount,
      attachmentsMissing: missingAttachmentCount
    },
    review: {
      projectCandidates: projectCandidateCount,
      pendingProjects: pendingProjectCount,
      approvedProjects: approvedProjectCount,
      rejectedProjects: rejectedProjectCount
    },
    analysis: {
      analysisUnits: analysisUnitCount,
      eligibleUnits: eligibleUnitCount,
      extractedUnits: extractedUnitCount,
      notProjectUnits: notProjectUnitCount,
      extractionErrorUnits: extractionErrorUnitCount
    },
    vision: {
      scoredImages: scoredImageCount,
      interestingImages: interestingImageCount,
      pendingImages: pendingImageCount,
      promptVersions
    },
    syncStatuses
  };
}

export function loadProjectListForReview(db, options = {}) {
  const status = options.status ?? "pending";
  const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 100);
  const requestedPage = Math.max(options.page ?? 1, 1);
  const totalCount = countProjectCandidates(db, { status });
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);
  const page = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  return {
    projects: listProjectCandidates(db, {
      status,
      limit: pageSize,
      offset
    }),
    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages
    }
  };
}

export function loadProjectDetailForReview(db, projectId) {
  return loadProjectForExportById(db, projectId);
}

export function loadAttachmentGallery(db, options = {}) {
  const interesting = options.interesting ?? "interesting";
  const limit = options.limit ?? 200;
  const channelId = options.channelId ?? null;

  const rows = loadAttachmentVisionScores(db, { channelId })
    .filter((row) => {
      if (interesting === "all") {
        return true;
      }

      if (interesting === "uninteresting") {
        return !row.interesting;
      }

      return row.interesting;
    })
    .slice(-limit)
    .reverse();

  return rows.map((row) => ({
    ...row,
    promptVersion: row.promptVersion ?? null,
    analyzedAt: row.analyzedAt ?? null
  }));
}
