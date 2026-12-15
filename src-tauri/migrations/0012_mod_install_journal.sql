CREATE TABLE mod_install_journal (
    id TEXT PRIMARY KEY,
    installation_id INTEGER NOT NULL REFERENCES installations(id) ON DELETE RESTRICT,
    mods_root TEXT NOT NULL,
    backup_root TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('prepared','applying','rolling_back','recovery_required','completed','rolled_back')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE mod_install_steps (
    transaction_id TEXT NOT NULL REFERENCES mod_install_journal(id) ON DELETE RESTRICT,
    ordinal INTEGER NOT NULL,
    relative_path TEXT NOT NULL,
    old_sha256 TEXT,
    new_sha256 TEXT,
    state TEXT NOT NULL CHECK (state IN ('pending','intent','applied','restored')),
    PRIMARY KEY (transaction_id, ordinal),
    UNIQUE (transaction_id, relative_path),
    CHECK (old_sha256 IS NOT NULL OR new_sha256 IS NOT NULL)
);

CREATE INDEX idx_mod_install_state ON mod_install_journal(installation_id, state);
CREATE UNIQUE INDEX idx_mod_install_active ON mod_install_journal(installation_id)
    WHERE state IN ('prepared','applying','rolling_back','recovery_required');

PRAGMA user_version = 12;
