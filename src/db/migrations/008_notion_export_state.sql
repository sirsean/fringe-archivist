CREATE TABLE notion_export_state (
  database_id TEXT NOT NULL,
  project_candidate_id TEXT NOT NULL,
  notion_page_id TEXT,
  content_hash TEXT,
  last_success_at TEXT,
  last_attempt_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_error TEXT,
  failure_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (database_id, project_candidate_id),
  FOREIGN KEY (project_candidate_id) REFERENCES project_candidates (id) ON DELETE CASCADE
);

CREATE INDEX idx_notion_export_state_database_id ON notion_export_state (database_id);
