import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ensureDirectory, resolveAttachmentsDirectory } from "../../db/paths.js";

function sanitizeFileExtension(filename, fallbackContentType) {
  const extension = path.extname(filename ?? "").toLowerCase();

  if (extension && extension.length <= 12) {
    return extension;
  }

  if (fallbackContentType === "image/png") {
    return ".png";
  }

  if (fallbackContentType === "image/webp") {
    return ".webp";
  }

  if (fallbackContentType === "image/gif") {
    return ".gif";
  }

  return ".jpg";
}

function buildAttachmentPath(rootDirectory, attachment, contentType) {
  const shard = attachment.attachmentId.slice(0, 2) || "xx";
  const extension = sanitizeFileExtension(attachment.filename, contentType ?? attachment.contentType ?? null);
  return path.join(rootDirectory, shard, `${attachment.attachmentId}${extension}`);
}

async function writeAttachmentFile(targetPath, buffer) {
  ensureDirectory(path.dirname(targetPath));
  await fs.writeFile(targetPath, buffer);
}

export async function downloadAttachmentBlob(attachment, config) {
  const attachmentsDirectory = resolveAttachmentsDirectory(config.databaseUrl, config.attachmentsDir);
  ensureDirectory(attachmentsDirectory);

  let response;

  try {
    response = await fetch(attachment.url, {
      redirect: "follow"
    });
  } catch (error) {
    return {
      fetchStatus: "download_error",
      lastError: error instanceof Error ? error.message : String(error)
    };
  }

  if (!response.ok) {
    const fetchStatus = response.status === 404 ? "download_missing" : "download_error";

    return {
      fetchStatus,
      lastError: `HTTP ${response.status}`
    };
  }

  const contentLengthHeader = response.headers.get("content-length");
  const declaredLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : null;

  if (declaredLength && declaredLength > config.attachmentMaxBytes) {
    return {
      fetchStatus: "skipped_too_large",
      contentType: response.headers.get("content-type")?.split(";")[0] ?? attachment.contentType ?? null,
      lastError: `Attachment exceeds ATTACHMENT_MAX_BYTES (${declaredLength} bytes)`
    };
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  if (buffer.byteLength > config.attachmentMaxBytes) {
    return {
      fetchStatus: "skipped_too_large",
      contentType: response.headers.get("content-type")?.split(";")[0] ?? attachment.contentType ?? null,
      lastError: `Attachment exceeds ATTACHMENT_MAX_BYTES after download (${buffer.byteLength} bytes)`
    };
  }

  const contentType = response.headers.get("content-type")?.split(";")[0] ?? attachment.contentType ?? null;
  const storagePath = buildAttachmentPath(attachmentsDirectory, attachment, contentType);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  await writeAttachmentFile(storagePath, buffer);

  return {
    fetchStatus: "downloaded",
    contentType,
    storagePath,
    sha256,
    byteSize: buffer.byteLength,
    fetchedAt: new Date().toISOString(),
    lastError: null
  };
}
