CREATE TABLE guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  parent_id TEXT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  topic TEXT,
  is_nsfw INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  accessible INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (guild_id) REFERENCES guilds (id)
);

CREATE TABLE threads (
  id TEXT PRIMARY KEY,
  parent_channel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  last_synced_at TEXT,
  FOREIGN KEY (parent_channel_id) REFERENCES channels (id)
);

CREATE TABLE authors (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  global_name TEXT,
  bot INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  thread_id TEXT,
  author_id TEXT,
  timestamp TEXT NOT NULL,
  edited_timestamp TEXT,
  content_raw TEXT NOT NULL DEFAULT '',
  content_normalized TEXT NOT NULL DEFAULT '',
  reply_to_message_id TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  reaction_count INTEGER NOT NULL DEFAULT 0,
  attachment_count INTEGER NOT NULL DEFAULT 0,
  link_count INTEGER NOT NULL DEFAULT 0,
  has_embed INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (channel_id) REFERENCES channels (id),
  FOREIGN KEY (thread_id) REFERENCES threads (id),
  FOREIGN KEY (author_id) REFERENCES authors (id),
  FOREIGN KEY (reply_to_message_id) REFERENCES messages (id)
);

CREATE TABLE message_links (
  message_id TEXT NOT NULL,
  url TEXT NOT NULL,
  domain TEXT,
  PRIMARY KEY (message_id, url),
  FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE
);

CREATE TABLE message_attachments (
  message_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT,
  url TEXT NOT NULL,
  PRIMARY KEY (message_id, attachment_id),
  FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE
);

CREATE TABLE sync_state (
  scope_type TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  oldest_message_fetched TEXT,
  newest_message_fetched TEXT,
  last_success_at TEXT,
  status TEXT NOT NULL,
  PRIMARY KEY (scope_type, scope_id)
);

CREATE TABLE analysis_units (
  id TEXT PRIMARY KEY,
  unit_type TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  thread_id TEXT,
  start_message_id TEXT,
  end_message_id TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  message_count INTEGER NOT NULL DEFAULT 0,
  heuristic_score REAL NOT NULL DEFAULT 0,
  embedding_status TEXT NOT NULL DEFAULT 'pending',
  extraction_status TEXT NOT NULL DEFAULT 'pending',
  FOREIGN KEY (channel_id) REFERENCES channels (id),
  FOREIGN KEY (thread_id) REFERENCES threads (id),
  FOREIGN KEY (start_message_id) REFERENCES messages (id),
  FOREIGN KEY (end_message_id) REFERENCES messages (id)
);

CREATE TABLE project_candidates (
  id TEXT PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  summary TEXT NOT NULL,
  first_seen_at TEXT,
  last_seen_at TEXT,
  confidence REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  source_unit_ids_json TEXT NOT NULL
);

CREATE TABLE project_evidence (
  project_candidate_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  rationale TEXT,
  PRIMARY KEY (project_candidate_id, message_id),
  FOREIGN KEY (project_candidate_id) REFERENCES project_candidates (id) ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE
);

CREATE TABLE project_links (
  project_candidate_id TEXT NOT NULL,
  url TEXT NOT NULL,
  role TEXT,
  PRIMARY KEY (project_candidate_id, url),
  FOREIGN KEY (project_candidate_id) REFERENCES project_candidates (id) ON DELETE CASCADE
);

CREATE INDEX idx_channels_guild_id ON channels (guild_id);
CREATE INDEX idx_threads_parent_channel_id ON threads (parent_channel_id);
CREATE INDEX idx_messages_channel_id_timestamp ON messages (channel_id, timestamp);
CREATE INDEX idx_messages_thread_id_timestamp ON messages (thread_id, timestamp);
CREATE INDEX idx_messages_author_id ON messages (author_id);
CREATE INDEX idx_analysis_units_channel_id ON analysis_units (channel_id);
CREATE INDEX idx_analysis_units_thread_id ON analysis_units (thread_id);
CREATE INDEX idx_project_candidates_status ON project_candidates (status);
