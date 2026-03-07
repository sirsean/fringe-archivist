import Database from "better-sqlite3";
import { ensureDatabaseDirectory, resolveDatabasePath } from "./paths.js";

export function openDatabase(databaseUrl) {
  const databasePath = resolveDatabasePath(databaseUrl);
  ensureDatabaseDirectory(databasePath);

  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("temp_store = MEMORY");
  return db;
}
