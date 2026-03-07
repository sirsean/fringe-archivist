CREATE TABLE attachment_blobs (
  message_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  content_type TEXT,
  storage_path TEXT,
  sha256 TEXT,
  byte_size INTEGER,
  fetched_at TEXT,
  fetch_status TEXT NOT NULL DEFAULT 'pending',
  last_error TEXT,
  PRIMARY KEY (message_id, attachment_id),
  FOREIGN KEY (message_id, attachment_id) REFERENCES message_attachments (message_id, attachment_id) ON DELETE CASCADE
);

CREATE TABLE attachment_vision_scores (
  message_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  prompt_version TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  interesting INTEGER NOT NULL DEFAULT 0,
  interesting_score REAL NOT NULL DEFAULT 0,
  artifact_type TEXT,
  summary TEXT,
  labels_json TEXT NOT NULL DEFAULT '[]',
  rationale TEXT,
  analyzed_at TEXT,
  response_id TEXT,
  usage_input_tokens INTEGER,
  usage_output_tokens INTEGER,
  last_error TEXT,
  PRIMARY KEY (message_id, attachment_id),
  FOREIGN KEY (message_id, attachment_id) REFERENCES message_attachments (message_id, attachment_id) ON DELETE CASCADE
);

CREATE INDEX idx_attachment_blobs_fetch_status ON attachment_blobs (fetch_status);
CREATE INDEX idx_attachment_vision_scores_status ON attachment_vision_scores (status);
