ALTER TABLE bulk_prepare_jobs ADD COLUMN target_installation_id INTEGER REFERENCES installations(id) ON DELETE RESTRICT;
ALTER TABLE bulk_prepare_jobs ADD COLUMN target_patch TEXT;
CREATE INDEX idx_bulk_prepare_inbox_scope ON bulk_prepare_jobs(inbox_id, target_installation_id, target_patch);
PRAGMA user_version = 14;
