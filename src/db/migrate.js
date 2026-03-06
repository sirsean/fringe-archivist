import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./connection.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const migrationsDir = path.join(currentDir, "migrations");

function getMigrationFiles() {
  return fs
    .readdirSync(migrationsDir)
    .filter((fileName) => fileName.endsWith(".sql"))
    .sort();
}

export function applyMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const appliedRows = db.prepare("SELECT name FROM schema_migrations").all();
  const applied = new Set(appliedRows.map((row) => row.name));
  const pending = getMigrationFiles().filter((fileName) => !applied.has(fileName));

  const applyMigration = db.transaction((fileName) => {
    const sql = fs.readFileSync(path.join(migrationsDir, fileName), "utf8");
    db.exec(sql);
    db.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(fileName);
  });

  for (const fileName of pending) {
    applyMigration(fileName);
  }

  return pending;
}

export function runMigrations(databaseUrl) {
  const db = openDatabase(databaseUrl);

  try {
    return applyMigrations(db);
  } finally {
    db.close();
  }
}
