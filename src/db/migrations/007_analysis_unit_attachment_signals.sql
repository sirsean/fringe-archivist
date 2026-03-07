ALTER TABLE analysis_units ADD COLUMN interesting_attachment_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE analysis_units ADD COLUMN interesting_attachment_labels_json TEXT NOT NULL DEFAULT '[]';
