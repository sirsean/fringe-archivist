import fs from "node:fs";
import path from "node:path";

export function resolveDatabasePath(databaseUrl) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  if (databaseUrl === ":memory:") {
    return databaseUrl;
  }

  if (databaseUrl.startsWith("file:")) {
    return path.resolve(databaseUrl.slice("file:".length));
  }

  return path.resolve(databaseUrl);
}

export function ensureDatabaseDirectory(databasePath) {
  if (databasePath === ":memory:") {
    return;
  }

  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
}

export function resolveAttachmentsDirectory(databaseUrl, attachmentsDir) {
  if (attachmentsDir) {
    return path.resolve(attachmentsDir);
  }

  const databasePath = resolveDatabasePath(databaseUrl);

  if (databasePath === ":memory:") {
    return path.resolve("./var/attachments");
  }

  return path.join(path.dirname(databasePath), "attachments");
}

export function ensureDirectory(directoryPath) {
  fs.mkdirSync(directoryPath, { recursive: true });
}
