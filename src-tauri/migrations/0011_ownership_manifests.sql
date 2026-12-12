CREATE TABLE ownership_manifests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installation_id INTEGER NOT NULL REFERENCES installations(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at TEXT NOT NULL
);

CREATE TABLE ownership_members (
    manifest_id INTEGER NOT NULL REFERENCES ownership_manifests(id) ON DELETE CASCADE,
    path_key TEXT NOT NULL,
    relative_path TEXT NOT NULL,
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    role TEXT NOT NULL CHECK (role IN ('exclusive', 'shared', 'preserve')),
    PRIMARY KEY (manifest_id, path_key)
);

CREATE INDEX idx_ownership_installation ON ownership_manifests(installation_id);
CREATE INDEX idx_ownership_member_path ON ownership_members(path_key);

PRAGMA user_version = 11;
