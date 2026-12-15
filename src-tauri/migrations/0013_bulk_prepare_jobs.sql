CREATE TABLE bulk_prepare_jobs (
    id INTEGER PRIMARY KEY,
    source_key TEXT NOT NULL UNIQUE,
    source_kind TEXT NOT NULL CHECK (source_kind IN ('manual','github_releases','staged')),
    filename TEXT NOT NULL,
    size_bytes INTEGER,
    modified_ms INTEGER,
    source_url TEXT,
    expected_sha256 TEXT,
    inbox_id TEXT,
    inspection_id TEXT,
    state TEXT NOT NULL CHECK (state IN ('queued','running','ready_for_review','failed','paused')),
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    updated_at TEXT NOT NULL
);
CREATE INDEX idx_bulk_prepare_state ON bulk_prepare_jobs(state,id);
PRAGMA user_version = 13;
