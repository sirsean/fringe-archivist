import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import { URL } from "node:url";
import { renderProjectMarkdown } from "../../export/markdown/render-project.js";
import { loadConfig } from "../../config/index.js";
import { openDatabase } from "../../db/connection.js";
import { runMigrations } from "../../db/migrate.js";
import { resolveAttachmentsDirectory } from "../../db/paths.js";
import {
  loadAttachmentGallery,
  loadProjectDetailForReview,
  loadProjectListForReview,
  loadReviewDashboard
} from "../../db/review-web-store.js";
import { updateProjectCandidateStatus } from "../../db/review-store.js";
import { createLogger } from "../../shared/logger.js";

const logger = createLogger({ name: "review:web" });
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};
const DEFAULT_PROJECT_PAGE_SIZE = 50;
const MAX_PROJECT_PAGE_SIZE = 100;

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    ...JSON_HEADERS,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  });
  response.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendText(response, statusCode, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(statusCode, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  });
  response.end(body);
}

function parseRequestBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk;
    });

    request.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });

    request.on("error", reject);
  });
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }

  return parsed;
}

function inferContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === ".png") {
    return "image/png";
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    return "image/jpeg";
  }

  if (extension === ".gif") {
    return "image/gif";
  }

  if (extension === ".webp") {
    return "image/webp";
  }

  if (extension === ".js") {
    return "text/javascript; charset=utf-8";
  }

  if (extension === ".css") {
    return "text/css; charset=utf-8";
  }

  if (extension === ".html") {
    return "text/html; charset=utf-8";
  }

  if (extension === ".svg") {
    return "image/svg+xml";
  }

  return "application/octet-stream";
}

function safeJoin(rootDirectory, relativePath) {
  const resolvedPath = path.resolve(rootDirectory, `.${relativePath}`);

  if (!resolvedPath.startsWith(rootDirectory)) {
    return null;
  }

  return resolvedPath;
}

function toUrlPath(filePath, rootDirectory) {
  return path.relative(rootDirectory, filePath).split(path.sep).join("/");
}

function createReviewWebHandler(config, options = {}) {
  const databaseUrl = config.databaseUrl;
  const attachmentsDirectory = resolveAttachmentsDirectory(databaseUrl, config.attachmentsDir);
  const clientDistDirectory = path.resolve(options.clientDistDirectory ?? "reviewer/dist");

  runMigrations(databaseUrl);

  return async (request, response) => {
    if (!request.url) {
      sendJson(response, 400, { error: "Missing request URL" });
      return;
    }

    const requestUrl = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);

    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
      });
      response.end();
      return;
    }

    if (requestUrl.pathname.startsWith("/attachments/")) {
      const targetPath = safeJoin(attachmentsDirectory, requestUrl.pathname.slice("/attachments".length));

      if (!targetPath || !fs.existsSync(targetPath)) {
        sendJson(response, 404, { error: "Attachment not found" });
        return;
      }

      response.writeHead(200, {
        "Content-Type": inferContentType(targetPath),
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*"
      });
      fs.createReadStream(targetPath).pipe(response);
      return;
    }

    const db = openDatabase(databaseUrl);

    try {
      if (requestUrl.pathname === "/api/health") {
        sendJson(response, 200, { ok: true });
        return;
      }

      if (requestUrl.pathname === "/api/status") {
        sendJson(response, 200, loadReviewDashboard(db));
        return;
      }

      if (requestUrl.pathname === "/api/projects") {
        const status = requestUrl.searchParams.get("status") ?? "pending";
        const page = parsePositiveInteger(requestUrl.searchParams.get("page"), 1);
        const pageSize = Math.min(
          parsePositiveInteger(requestUrl.searchParams.get("pageSize"), DEFAULT_PROJECT_PAGE_SIZE),
          MAX_PROJECT_PAGE_SIZE
        );

        sendJson(response, 200, {
          ...loadProjectListForReview(db, {
            status,
            page,
            pageSize
          })
        });
        return;
      }

      if (requestUrl.pathname === "/api/images") {
        const interesting = requestUrl.searchParams.get("interesting") ?? "interesting";
        const limit = Number.parseInt(requestUrl.searchParams.get("limit") ?? "200", 10);
        const channelId = requestUrl.searchParams.get("channelId") ?? undefined;

        sendJson(response, 200, {
          images: loadAttachmentGallery(db, {
            interesting,
            limit: Number.isFinite(limit) ? limit : 200,
            channelId
          }).map((image) => ({
            ...image,
            imageUrl: image.storagePath ? `/attachments/${toUrlPath(image.storagePath, attachmentsDirectory)}` : null
          }))
        });
        return;
      }

      const projectMatch = requestUrl.pathname.match(/^\/api\/projects\/([^/]+)$/);

      if (projectMatch && request.method === "GET") {
        const projectId = decodeURIComponent(projectMatch[1]);
        const project = loadProjectDetailForReview(db, projectId);

        if (!project) {
          sendJson(response, 404, { error: `Project ${projectId} was not found` });
          return;
        }

        sendJson(response, 200, {
          project: {
            ...project,
            markdown: renderProjectMarkdown(project),
            interestingAttachments: project.interestingAttachments.map((attachment) => ({
              ...attachment,
              imageUrl: attachment.storagePath
                ? `/attachments/${toUrlPath(attachment.storagePath, attachmentsDirectory)}`
                : null
            }))
          }
        });
        return;
      }

      const reviewMatch = requestUrl.pathname.match(/^\/api\/projects\/([^/]+)\/review$/);

      if (reviewMatch && request.method === "POST") {
        const projectId = decodeURIComponent(reviewMatch[1]);
        const body = await parseRequestBody(request);
        const status = body.status;
        const note = typeof body.note === "string" ? body.note : null;

        if (!["approved", "rejected", "pending"].includes(status)) {
          sendJson(response, 400, { error: "status must be one of approved, rejected, pending" });
          return;
        }

        const result = updateProjectCandidateStatus(db, projectId, status, note);

        if (!result.updated) {
          sendJson(response, 404, { error: `Project ${projectId} was not found` });
          return;
        }

        const project = loadProjectDetailForReview(db, projectId);
        sendJson(response, 200, { updated: true, project });
        return;
      }
    } catch (error) {
      logger.error(error instanceof Error ? error.message : String(error));
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : String(error)
      });
      return;
    } finally {
      db.close();
    }

    if (request.method === "GET" && fs.existsSync(clientDistDirectory)) {
      const assetPath = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
      const targetPath = safeJoin(clientDistDirectory, assetPath);

      if (targetPath && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
        response.writeHead(200, {
          "Content-Type": inferContentType(targetPath),
          "Cache-Control": "public, max-age=300"
        });
        fs.createReadStream(targetPath).pipe(response);
        return;
      }
    }

    const indexPath = path.join(clientDistDirectory, "index.html");

    if (request.method === "GET" && fs.existsSync(indexPath)) {
      sendText(response, 200, fs.readFileSync(indexPath, "utf8"), "text/html; charset=utf-8");
      return;
    }

    sendText(
      response,
      404,
      "Reviewer UI client is not built yet. Start the Vite client or run npm run review:web:build.\n"
    );
  };
}

export async function runReviewWebServer(options = {}) {
  const { config } = loadConfig({
    strict: true,
    require: ["databaseUrl"]
  });

  const port = Number.parseInt(options.port ?? process.env.REVIEW_WEB_PORT ?? "4310", 10);
  const handler = createReviewWebHandler(config, {
    clientDistDirectory: options.clientDistDirectory
  });
  const server = createServer((request, response) => {
    handler(request, response).catch((error) => {
      logger.error(error instanceof Error ? error.message : String(error));
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : String(error)
      });
    });
  });

  await new Promise((resolve) => {
    server.listen(port, resolve);
  });

  logger.info(`review web server listening on http://127.0.0.1:${port}`);
}
