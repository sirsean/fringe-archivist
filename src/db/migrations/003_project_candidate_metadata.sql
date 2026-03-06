ALTER TABLE project_candidates ADD COLUMN alternate_names_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE project_candidates ADD COLUMN categories_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE project_candidates ADD COLUMN people_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE project_candidates ADD COLUMN timeline_events_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE project_candidates ADD COLUMN notes TEXT;
