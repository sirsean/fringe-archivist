import Database from "better-sqlite3";
import { ensureDatabaseDirectory, resolveDatabasePath } from "./paths.js";

export function openDatabase(databaseUrl) {
  const databasePath = resolveDatabasePath(databaseUrl);
  ensureDatabaseDirectory(databasePath);

  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  return db;
}
