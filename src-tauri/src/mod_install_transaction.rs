//! Transaction core shared by isolated rehearsal and explicitly reviewed installation.
//! Live callers must hold the operation gate and provide a safety check.
use std::{
    collections::BTreeSet,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::{archive_engine, download_inbox, fingerprint, storage};

const MAX_FILE_BYTES: u64 = 256 * 1024 * 1024;
const MAX_STEPS: usize = 4096;

#[derive(Debug)]
pub(crate) struct Change {
    pub(crate) relative_path: String,
    pub(crate) old_sha256: Option<String>,
    pub(crate) new_sha256: Option<String>,
    // Trusted native staging path, never a renderer-supplied path.
    pub(crate) staged: Option<PathBuf>,
}

#[derive(Debug)]
struct Step {
    ordinal: i64,
    path: String,
    old: Option<String>,
    new: Option<String>,
    state: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PendingTransaction {
    id: String,
    installation_id: i64,
    state: String,
}

fn err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn journal(db: &Path) -> Result<Connection, String> {
    let connection = storage::open(db).map_err(err)?;
    connection
        .execute_batch("PRAGMA synchronous = FULL;")
        .map_err(err)?;
    Ok(connection)
}

pub(crate) fn canonical_dir(path: &Path) -> Result<PathBuf, String> {
    if !download_inbox::safe_metadata(path)?.is_dir() {
        return Err("transaction_not_directory".into());
    }
    fs::canonicalize(path).map_err(err)
}

// Existing directories only. No implicit folder creation, alias resolution or
// crossing a reparse point. Revalidate each use. External races are not locked
// by this helper; live caller must provide exclusive access.
pub(crate) fn target(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = archive_engine::normalized_path(relative)?;
    let extension = Path::new(&path)
        .extension()
        .and_then(|v| v.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "package" | "ts4script") {
        return Err("transaction_invalid_target".into());
    }
    if canonical_dir(root)? != root {
        return Err("transaction_root_changed".into());
    }
    let parts: Vec<_> = path.split('/').collect();
    let mut parent = root.to_path_buf();
    for part in &parts[..parts.len() - 1] {
        let next = parent.join(part);
        let canonical = canonical_dir(&next)?;
        if canonical.parent() != Some(parent.as_path()) || canonical != next {
            return Err("transaction_unsafe_parent".into());
        }
        parent = canonical;
    }
    Ok(parent.join(parts[parts.len() - 1]))
}

fn hash_state(path: &Path) -> Result<Option<String>, String> {
    match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(err(error)),
        Ok(_) => {
            let metadata = download_inbox::safe_metadata(path)?;
            if !metadata.is_file() || metadata.len() > MAX_FILE_BYTES {
                return Err("transaction_unsafe_file".into());
            }
            fingerprint::sha256_file(path, || false).map_err(err)
        }
    }
}

pub(crate) fn verify(path: &Path, expected: Option<&str>) -> Result<(), String> {
    if hash_state(path)?.as_deref() != expected {
        return Err("transaction_hash_mismatch".into());
    }
    Ok(())
}

fn valid_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

pub(crate) fn copy_verified(
    source: &Path,
    destination: &Path,
    expected: &str,
) -> Result<(), String> {
    verify(source, Some(expected))?;
    let mut input = File::open(source).map_err(err)?;
    let mut output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination)
        .map_err(err)?;
    let copied = std::io::copy(
        &mut Read::by_ref(&mut input).take(MAX_FILE_BYTES + 1),
        &mut output,
    )
    .map_err(err)?;
    if copied > MAX_FILE_BYTES {
        return Err("transaction_size_limit".into());
    }
    output.flush().map_err(err)?;
    output.sync_all().map_err(err)?;
    drop(output);
    verify(destination, Some(expected))
}

fn backup_path(root: &Path, ordinal: i64) -> PathBuf {
    root.join(format!("{ordinal}.backup"))
}

fn staged_path(root: &Path, ordinal: i64) -> PathBuf {
    root.join(format!("{ordinal}.incoming"))
}

fn temp_path(target: &Path, id: &str, ordinal: i64, phase: &str) -> Result<PathBuf, String> {
    let parent = target.parent().ok_or("transaction_invalid_target")?;
    Ok(parent.join(format!(".smh-{id}-{ordinal}-{phase}.tmp")))
}

fn state(connection: &Connection, id: &str, value: &str) -> Result<(), String> {
    let changed = connection.execute(
        "UPDATE mod_install_journal SET state = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, value],
    ).map_err(err)?;
    if changed != 1 {
        return Err("transaction_missing".into());
    }
    Ok(())
}

fn step_state(connection: &Connection, id: &str, ordinal: i64, value: &str) -> Result<(), String> {
    let changed = connection
        .execute(
            "UPDATE mod_install_steps SET state = ?3 WHERE transaction_id = ?1 AND ordinal = ?2",
            params![id, ordinal, value],
        )
        .map_err(err)?;
    if changed != 1 {
        return Err("transaction_step_missing".into());
    }
    Ok(())
}

fn steps(connection: &Connection, id: &str) -> Result<Vec<Step>, String> {
    let mut statement = connection
        .prepare(
            "SELECT ordinal, relative_path, old_sha256, new_sha256, state
         FROM mod_install_steps WHERE transaction_id = ?1 ORDER BY ordinal",
        )
        .map_err(err)?;
    let rows = statement
        .query_map([id], |row| {
            Ok(Step {
                ordinal: row.get(0)?,
                path: row.get(1)?,
                old: row.get(2)?,
                new: row.get(3)?,
                state: row.get(4)?,
            })
        })
        .map_err(err)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(err)
}

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 100 && id.bytes().all(|b| b.is_ascii_digit() || b == b'-')
}

fn backup_base(app_data: &Path) -> Result<PathBuf, String> {
    let parent = canonical_dir(app_data)?;
    let root = parent.join("mod-install-backups");
    match fs::create_dir(&root) {
        Ok(()) => (),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
        Err(e) => return Err(err(e)),
    }
    let root = canonical_dir(&root)?;
    if root.parent() != Some(parent.as_path()) {
        return Err("transaction_backup_root".into());
    }
    Ok(root)
}

// Back up and verify every old byte and copy every incoming member before
// publishing the transaction. This function performs no Mods writes.
pub(crate) fn prepare(
    db: &Path,
    app_data: &Path,
    installation_id: i64,
    changes: &[Change],
) -> Result<String, String> {
    let _gate = crate::mods_gate::acquire(db)?;
    prepare_locked(db, app_data, installation_id, changes)
}

pub(crate) fn prepare_locked(
    db: &Path,
    app_data: &Path,
    installation_id: i64,
    changes: &[Change],
) -> Result<String, String> {
    if changes.is_empty() || changes.len() > MAX_STEPS {
        return Err("transaction_step_limit".into());
    }
    let mut connection = journal(db)?;
    let stored: String = connection
        .query_row(
            "SELECT mods_root FROM installations WHERE id = ?1",
            [installation_id],
            |r| r.get(0),
        )
        .map_err(err)?;
    let root = canonical_dir(Path::new(&stored))?;
    let base = backup_base(app_data)?;
    if base.starts_with(&root) || root.starts_with(&base) {
        return Err("transaction_backup_overlap".into());
    }
    let (id, backup) = download_inbox::allocate(&base)?;
    let mut seen = BTreeSet::new();
    for (index, change) in changes.iter().enumerate() {
        let path = archive_engine::normalized_path(&change.relative_path)?;
        if !seen.insert(path.to_lowercase())
            || change.old_sha256 == change.new_sha256
            || change
                .old_sha256
                .iter()
                .chain(change.new_sha256.iter())
                .any(|h| !valid_hash(h))
            || change.staged.is_some() != change.new_sha256.is_some()
        {
            return Err("transaction_invalid_change".into());
        }
        let destination = target(&root, &path)?;
        verify(&destination, change.old_sha256.as_deref())?;
        if let Some(old) = &change.old_sha256 {
            copy_verified(&destination, &backup_path(&backup, index as i64), old)?;
        }
        if let (Some(source), Some(new)) = (&change.staged, &change.new_sha256) {
            copy_verified(source, &staged_path(&backup, index as i64), new)?;
        }
    }
    let tx = connection.transaction().map_err(err)?;
    tx.execute(
        "INSERT INTO mod_install_journal (id, installation_id, mods_root, backup_root, state, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'prepared', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
        params![id, installation_id, root.to_str().ok_or("transaction_non_utf8_root")?, backup.to_str().ok_or("transaction_non_utf8_backup")?],
    ).map_err(err)?;
    for (index, change) in changes.iter().enumerate() {
        tx.execute(
            "INSERT INTO mod_install_steps (transaction_id, ordinal, relative_path, old_sha256, new_sha256, state)
             VALUES (?1, ?2, ?3, ?4, ?5, 'pending')",
            params![id, index as i64, archive_engine::normalized_path(&change.relative_path)?, change.old_sha256, change.new_sha256],
        ).map_err(err)?;
    }
    tx.commit().map_err(err)?;
    Ok(id)
}

fn load_roots(
    connection: &Connection,
    app_data: &Path,
    id: &str,
) -> Result<(PathBuf, PathBuf, String), String> {
    if !safe_id(id) {
        return Err("transaction_invalid_id".into());
    }
    let (root, backup, status, current): (String, String, String, String) = connection
        .query_row(
            "SELECT j.mods_root, j.backup_root, j.state, i.mods_root FROM mod_install_journal j
         JOIN installations i ON i.id = j.installation_id WHERE j.id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(err)?
        .ok_or("transaction_missing")?;
    let root = PathBuf::from(root);
    let backup = PathBuf::from(backup);
    if canonical_dir(&root)? != root
        || canonical_dir(Path::new(&current))? != root
        || canonical_dir(&backup)? != backup
        || backup.parent() != Some(backup_base(app_data)?.as_path())
        || backup.file_name().and_then(|n| n.to_str()) != Some(id)
    {
        return Err("transaction_root_changed".into());
    }
    Ok((root, backup, status))
}

fn install_one(root: &Path, backup: &Path, id: &str, step: &Step) -> Result<(), String> {
    let destination = target(root, &step.path)?;
    verify(&destination, step.old.as_deref())?;
    if let Some(old) = &step.old {
        verify(&backup_path(backup, step.ordinal), Some(old))?;
    }
    match &step.new {
        Some(new) => {
            let temporary = temp_path(&destination, id, step.ordinal, "apply")?;
            copy_verified(&staged_path(backup, step.ordinal), &temporary, new)?;
            verify(&destination, step.old.as_deref())?;
            if step.old.is_some() {
                fs::rename(&temporary, &destination).map_err(err)?;
            } else {
                // Create destination without clobbering any newly created file.
                fs::hard_link(&temporary, &destination).map_err(err)?;
                fs::remove_file(&temporary).map_err(err)?;
            }
        }
        None => fs::remove_file(&destination).map_err(err)?,
    }
    verify(&destination, step.new.as_deref())
}

// Internal entry point: caller must already hold the shared mutation guard.
// Fault hook runs after durable intent and after filesystem change.
pub(crate) fn apply(
    db: &Path,
    app_data: &Path,
    id: &str,
    checkpoint: impl FnMut(&str, i64) -> Result<(), String>,
) -> Result<(), String> {
    let _gate = crate::mods_gate::acquire(db)?;
    apply_locked(db, app_data, id, checkpoint, || Ok(()), |_, _| Ok(()))
}

pub(crate) fn apply_locked(
    db: &Path,
    app_data: &Path,
    id: &str,
    mut checkpoint: impl FnMut(&str, i64) -> Result<(), String>,
    safety: impl Fn() -> Result<(), String>,
    finalize: impl FnOnce(&rusqlite::Transaction<'_>, &str) -> Result<(), String>,
) -> Result<(), String> {
    let mut connection = journal(db)?;
    safety()?;
    let (root, backup, status) = load_roots(&connection, app_data, id)?;
    if status != "prepared" {
        return Err("transaction_not_prepared".into());
    }
    let steps = steps(&connection, id)?;
    // Verify the entire set again before touching any target.
    for step in &steps {
        verify(&target(&root, &step.path)?, step.old.as_deref())?;
        if let Some(old) = &step.old {
            verify(&backup_path(&backup, step.ordinal), Some(old))?;
        }
        if let Some(new) = &step.new {
            verify(&staged_path(&backup, step.ordinal), Some(new))?;
        }
    }
    state(&connection, id, "applying")?;
    let result = (|| {
        for step in &steps {
            safety()?;
            step_state(&connection, id, step.ordinal, "intent")?;
            checkpoint("intent", step.ordinal)?;
            install_one(&root, &backup, id, step)?;
            checkpoint("disk_changed", step.ordinal)?;
            step_state(&connection, id, step.ordinal, "applied")?;
            checkpoint("applied", step.ordinal)?;
        }
        for step in &steps {
            verify(&target(&root, &step.path)?, step.new.as_deref())?;
        }
        safety()?;
        let tx = connection.transaction().map_err(err)?;
        finalize(&tx, id)?;
        state(&tx, id, "completed")?;
        tx.commit().map_err(err)
    })();
    if let Err(cause) = result {
        // If a real process crash prevents this handler, startup marks it
        // recovery_required; the same reconciliation logic can be retried.
        if rollback_inner(db, app_data, id, &safety).is_err() {
            let _ = state(&connection, id, "recovery_required");
            return Err(format!("transaction_recovery_required: {cause}"));
        }
        return Err(format!("transaction_rolled_back: {cause}"));
    }
    Ok(())
}

pub(crate) fn rollback(db: &Path, app_data: &Path, id: &str) -> Result<(), String> {
    let _gate = crate::mods_gate::acquire(db)?;
    rollback_inner(db, app_data, id, &|| Ok(()))
}

pub(crate) fn recover_live(
    db: &Path,
    app_data: &Path,
    id: &str,
    safety: impl Fn() -> Result<(), String>,
) -> Result<(), String> {
    let _gate = crate::mods_gate::acquire(db)?;
    rollback_inner(db, app_data, id, &safety)
}

fn rollback_inner(
    db: &Path,
    app_data: &Path,
    id: &str,
    safety: &impl Fn() -> Result<(), String>,
) -> Result<(), String> {
    safety()?;
    let connection = journal(db)?;
    let (root, backup, status) = load_roots(&connection, app_data, id)?;
    if status == "rolled_back" {
        return Ok(());
    }
    if !matches!(
        status.as_str(),
        "prepared" | "applying" | "rolling_back" | "recovery_required"
    ) {
        return Err("transaction_not_recoverable".into());
    }
    state(&connection, id, "rolling_back")?;
    let result = (|| {
        let steps = steps(&connection, id)?;
        // Preflight entire rollback; never overwrite bytes matching neither old nor new.
        for step in &steps {
            let destination = target(&root, &step.path)?;
            let observed = hash_state(&destination)?;
            if matches!(step.state.as_str(), "pending" | "restored") {
                if observed != step.old {
                    return Err("transaction_external_change".into());
                }
            } else if observed != step.old && observed != step.new {
                return Err("transaction_external_change".into());
            }
            if let Some(old) = &step.old {
                verify(&backup_path(&backup, step.ordinal), Some(old))?;
            }
        }
        for step in steps.iter().rev() {
            safety()?;
            let destination = target(&root, &step.path)?;
            let observed = hash_state(&destination)?;
            if observed != step.old {
                if observed != step.new || matches!(step.state.as_str(), "pending" | "restored") {
                    return Err("transaction_external_change".into());
                }
                if let Some(old) = &step.old {
                    let temporary = temp_path(&destination, id, step.ordinal, "restore")?;
                    // A previous recovery may have staged the exact backup.
                    match hash_state(&temporary)? {
                        None => {
                            copy_verified(&backup_path(&backup, step.ordinal), &temporary, old)?
                        }
                        Some(hash) if hash == *old => (),
                        _ => return Err("transaction_restore_temp_conflict".into()),
                    }
                    verify(&destination, step.new.as_deref())?;
                    if step.new.is_some() {
                        fs::rename(&temporary, &destination).map_err(err)?;
                    } else {
                        fs::hard_link(&temporary, &destination).map_err(err)?;
                        fs::remove_file(&temporary).map_err(err)?;
                    }
                } else {
                    verify(&destination, step.new.as_deref())?;
                    fs::remove_file(&destination).map_err(err)?;
                }
            }
            verify(&destination, step.old.as_deref())?;
            // Only delete known complete private temp bytes, never unknown ones.
            for (phase, expected) in [("apply", &step.new), ("restore", &step.old)] {
                let temporary = temp_path(&destination, id, step.ordinal, phase)?;
                if let Some(hash) = hash_state(&temporary)? {
                    if expected.as_deref() != Some(hash.as_str()) {
                        return Err("transaction_temp_requires_review".into());
                    }
                    fs::remove_file(temporary).map_err(err)?;
                }
            }
            step_state(&connection, id, step.ordinal, "restored")?;
        }
        state(&connection, id, "rolled_back")
    })();
    if result.is_err() {
        let _ = state(&connection, id, "recovery_required");
    }
    result
}

// Startup is deliberately metadata-only until the game/process exclusion
// contract is implemented. No unsafe automatic recovery while Sims is open.
pub(crate) fn mark_interrupted(db: &Path) -> Result<(), String> {
    let _gate = crate::mods_gate::acquire(db)?;
    let connection = journal(db)?;
    connection.execute(
        "UPDATE mod_install_journal SET state = 'recovery_required', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE state IN ('applying','rolling_back')", [],
    ).map_err(err)?;
    Ok(())
}

pub(crate) fn pending(db: &Path) -> Result<Vec<PendingTransaction>, String> {
    let connection = journal(db)?;
    let mut statement = connection.prepare(
        "SELECT id, installation_id, state FROM mod_install_journal
         WHERE state IN ('prepared','applying','rolling_back','recovery_required') ORDER BY created_at, id",
    ).map_err(err)?;
    let rows = statement
        .query_map([], |r| {
            Ok(PendingTransaction {
                id: r.get(0)?,
                installation_id: r.get(1)?,
                state: r.get(2)?,
            })
        })
        .map_err(err)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    struct Fixture {
        _temp: TempDir,
        app: PathBuf,
        db: PathBuf,
        mods: PathBuf,
        id: String,
    }

    fn digest(bytes: &[u8]) -> String {
        use sha2::{Digest, Sha256};
        format!("{:x}", Sha256::digest(bytes))
    }

    fn fixture() -> Fixture {
        let temp = TempDir::new().unwrap();
        let app = temp.path().join("app");
        let mods = temp.path().join("Mods");
        fs::create_dir(&app).unwrap();
        fs::create_dir(&mods).unwrap();
        let db = app.join("db.sqlite");
        let connection = journal(&db).unwrap();
        connection.execute(
            "INSERT INTO installations (id, game_root, mods_root, platform, discovered_at, last_seen_at)
             VALUES (1, 'game', ?1, 'windows', 'now', 'now')",
            [mods.to_str().unwrap()],
        ).unwrap();
        drop(connection);
        fs::write(mods.join("core.package"), b"old core").unwrap();
        fs::write(mods.join("obsolete.package"), b"old module").unwrap();
        fs::write(mods.join("unrelated.package"), b"do not touch").unwrap();
        let core = app.join("core.incoming");
        let extra = app.join("extra.incoming");
        fs::write(&core, b"new core").unwrap();
        fs::write(&extra, b"new extra").unwrap();
        let id = prepare(
            &db,
            &app,
            1,
            &[
                Change {
                    relative_path: "core.package".into(),
                    old_sha256: Some(digest(b"old core")),
                    new_sha256: Some(digest(b"new core")),
                    staged: Some(core),
                },
                Change {
                    relative_path: "obsolete.package".into(),
                    old_sha256: Some(digest(b"old module")),
                    new_sha256: None,
                    staged: None,
                },
                Change {
                    relative_path: "extra.package".into(),
                    old_sha256: None,
                    new_sha256: Some(digest(b"new extra")),
                    staged: Some(extra),
                },
            ],
        )
        .unwrap();
        Fixture {
            _temp: temp,
            app,
            db,
            mods,
            id,
        }
    }

    fn original(f: &Fixture) {
        assert_eq!(fs::read(f.mods.join("core.package")).unwrap(), b"old core");
        assert_eq!(
            fs::read(f.mods.join("obsolete.package")).unwrap(),
            b"old module"
        );
        assert!(!f.mods.join("extra.package").exists());
        assert_eq!(
            fs::read(f.mods.join("unrelated.package")).unwrap(),
            b"do not touch"
        );
    }

    #[test]
    fn commits_multifile_change_and_preserves_unrelated_content() {
        let f = fixture();
        original(&f);
        apply(&f.db, &f.app, &f.id, |_, _| Ok(())).unwrap();
        assert_eq!(fs::read(f.mods.join("core.package")).unwrap(), b"new core");
        assert!(!f.mods.join("obsolete.package").exists());
        assert_eq!(
            fs::read(f.mods.join("extra.package")).unwrap(),
            b"new extra"
        );
        assert_eq!(
            fs::read(f.mods.join("unrelated.package")).unwrap(),
            b"do not touch"
        );
        assert!(pending(&f.db).unwrap().is_empty());
    }

    #[test]
    fn injected_failure_at_every_durable_boundary_restores_originals() {
        for phase in ["intent", "disk_changed", "applied"] {
            for ordinal in 0..3 {
                let f = fixture();
                let error = apply(&f.db, &f.app, &f.id, |point, index| {
                    if point == phase && index == ordinal {
                        Err("injected".into())
                    } else {
                        Ok(())
                    }
                })
                .unwrap_err();
                assert!(error.starts_with("transaction_rolled_back"));
                original(&f);
                rollback(&f.db, &f.app, &f.id).unwrap();
                assert!(pending(&f.db).unwrap().is_empty());
            }
        }
    }

    #[test]
    fn restart_reconciles_intent_without_applied_marker() {
        let f = fixture();
        let connection = journal(&f.db).unwrap();
        let (root, backup, _) = load_roots(&connection, &f.app, &f.id).unwrap();
        let steps = steps(&connection, &f.id).unwrap();
        state(&connection, &f.id, "applying").unwrap();
        step_state(&connection, &f.id, 0, "intent").unwrap();
        install_one(&root, &backup, &f.id, &steps[0]).unwrap();
        drop(connection);
        mark_interrupted(&f.db).unwrap();
        assert_eq!(pending(&f.db).unwrap()[0].state, "recovery_required");
        rollback(&f.db, &f.app, &f.id).unwrap();
        original(&f);
    }

    #[test]
    fn recovery_refuses_external_edits_and_preserves_backup() {
        let f = fixture();
        let connection = journal(&f.db).unwrap();
        let (root, backup, _) = load_roots(&connection, &f.app, &f.id).unwrap();
        let steps = steps(&connection, &f.id).unwrap();
        state(&connection, &f.id, "applying").unwrap();
        step_state(&connection, &f.id, 0, "intent").unwrap();
        install_one(&root, &backup, &f.id, &steps[0]).unwrap();
        drop(connection);
        fs::write(f.mods.join("core.package"), b"user modification").unwrap();
        assert!(rollback(&f.db, &f.app, &f.id).is_err());
        assert_eq!(pending(&f.db).unwrap()[0].state, "recovery_required");
        assert_eq!(
            fs::read(f.mods.join("core.package")).unwrap(),
            b"user modification"
        );
        assert_eq!(fs::read(backup_path(&backup, 0)).unwrap(), b"old core");
        assert_eq!(
            fs::read(f.mods.join("obsolete.package")).unwrap(),
            b"old module"
        );
    }

    #[test]
    fn preflight_refuses_changed_target_before_any_mutation() {
        let f = fixture();
        fs::write(f.mods.join("obsolete.package"), b"external edit").unwrap();
        assert!(apply(&f.db, &f.app, &f.id, |_, _| Ok(())).is_err());
        assert_eq!(fs::read(f.mods.join("core.package")).unwrap(), b"old core");
        assert!(!f.mods.join("extra.package").exists());
        assert_eq!(
            fs::read(f.mods.join("obsolete.package")).unwrap(),
            b"external edit"
        );
    }

    #[test]
    fn failed_metadata_finalization_rolls_back_files() {
        let f = fixture();
        let _gate = crate::mods_gate::acquire(&f.db).unwrap();
        let result = apply_locked(
            &f.db,
            &f.app,
            &f.id,
            |_, _| Ok(()),
            || Ok(()),
            |_, _| Err("metadata_write_failed".into()),
        );
        assert!(result.unwrap_err().starts_with("transaction_rolled_back"));
        original(&f);
    }
}
