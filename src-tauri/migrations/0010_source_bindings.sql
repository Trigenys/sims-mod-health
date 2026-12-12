CREATE TABLE source_bindings (
    installation_id INTEGER NOT NULL REFERENCES installations(id) ON DELETE CASCADE,
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    source_url TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (installation_id, sha256)
);

PRAGMA user_version = 10;
