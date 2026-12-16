use std::{
    collections::HashSet,
    fs,
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::params;
use serde::Serialize;

use crate::{fingerprint, game_process, mods_gate, storage};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ToggleModResult {
    pub(crate) relative_path: String,
    pub(crate) enabled: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QuarantineDuplicatesResult {
    pub(crate) quarantined_count: usize,
    pub(crate) quarantine_dir: String,
    pub(crate) kept_path: String,
}

pub(crate) fn validate_relative_path(relative_path: &str) -> Result<PathBuf, String> {
    let trimmed = relative_path.trim();
    if trimmed.is_empty() {
        return Err("invalid_relative_path".into());
    }
    let rel = Path::new(trimmed);
    let mut normalized = PathBuf::new();
    for component in rel.components() {
        match component {
            Component::Normal(part) => normalized.push(part),
            _ => return Err("invalid_relative_path".into()),
        }
    }
    if normalized.as_os_str().is_empty() {
        return Err("invalid_relative_path".into());
    }
    Ok(normalized)
}

pub(crate) fn resolve_confined_file(
    mods_root: &Path,
    relative_path: &str,
) -> Result<PathBuf, String> {
    let rel = validate_relative_path(relative_path)?;
    let canonical_root =
        fs::canonicalize(mods_root).map_err(|_| "mods_root_unavailable".to_string())?;
    let canonical_target = fs::canonicalize(canonical_root.join(&rel))
        .map_err(|_| "mod_file_not_found".to_string())?;
    if !canonical_target.starts_with(&canonical_root) {
        return Err("path_outside_mods".into());
    }
    if !canonical_target.is_file() {
        return Err("mod_file_not_found".into());
    }
    Ok(canonical_target)
}

fn hash_sha256(path: &Path) -> Result<String, String> {
    fingerprint::sha256_file(path, || false)
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "hash_cancelled".to_string())
}

fn latest_installation(connection: &rusqlite::Connection) -> Result<(i64, PathBuf), String> {
    let (id, mods_root): (i64, String) = connection
        .query_row(
            "SELECT id, mods_root FROM installations ORDER BY last_seen_at DESC, id DESC LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|_| "installation_not_found".to_string())?;
    Ok((id, PathBuf::from(mods_root)))
}

fn compute_toggled_relative_path(relative_path: &str, enable: bool) -> Result<String, String> {
    let normalized = relative_path.trim().replace('\\', "/");
    let lower = normalized.to_ascii_lowercase();
    if enable {
        if lower.ends_with(".package.disabled") || lower.ends_with(".ts4script.disabled") {
            let new_len = normalized.len() - ".disabled".len();
            Ok(normalized[..new_len].to_string())
        } else if lower.ends_with(".package") || lower.ends_with(".ts4script") {
            Ok(normalized)
        } else {
            Err("unsupported_mod_extension".into())
        }
    } else if lower.ends_with(".package.disabled") || lower.ends_with(".ts4script.disabled") {
        Ok(normalized)
    } else if lower.ends_with(".package") || lower.ends_with(".ts4script") {
        Ok(format!("{normalized}.disabled"))
    } else {
        Err("unsupported_mod_extension".into())
    }
}

pub(crate) fn toggle_mod_enabled(
    database_path: &Path,
    relative_path: &str,
    enable: bool,
) -> Result<ToggleModResult, String> {
    if game_process::status() == "running" {
        return Err("game_is_running".into());
    }
    let _gate =
        mods_gate::acquire(database_path).map_err(|_| "mods_operation_in_progress".to_string())?;
    let connection = storage::open(database_path).map_err(|error| error.to_string())?;
    let (installation_id, mods_root) = latest_installation(&connection)?;
    toggle_mod_enabled_in_db(
        &connection,
        installation_id,
        &mods_root,
        relative_path,
        enable,
    )
}

fn toggle_mod_enabled_in_db(
    connection: &rusqlite::Connection,
    installation_id: i64,
    mods_root: &Path,
    relative_path: &str,
    enable: bool,
) -> Result<ToggleModResult, String> {
    let current_rel = relative_path.trim().replace('\\', "/");
    let next_rel = compute_toggled_relative_path(&current_rel, enable)?;
    let source = resolve_confined_file(mods_root, &current_rel)?;

    if next_rel == current_rel {
        let enabled_int: i64 = if enable { 1 } else { 0 };
        let _ = connection.execute(
            "UPDATE local_files SET enabled = ?1 WHERE installation_id = ?2 AND relative_path = ?3",
            params![enabled_int, installation_id, current_rel],
        );
        return Ok(ToggleModResult {
            relative_path: current_rel,
            enabled: enable,
        });
    }

    let next_rel_path = validate_relative_path(&next_rel)?;
    let canonical_root =
        fs::canonicalize(mods_root).map_err(|_| "mods_root_unavailable".to_string())?;
    let destination = canonical_root.join(&next_rel_path);
    if destination.exists() {
        return Err("target_already_exists".into());
    }

    fs::rename(&source, &destination).map_err(|error| format!("rename_failed: {error}"))?;

    let enabled_int: i64 = if enable { 1 } else { 0 };
    connection
        .execute(
            "UPDATE local_files
             SET relative_path = ?1, enabled = ?2
             WHERE installation_id = ?3 AND relative_path = ?4",
            params![next_rel, enabled_int, installation_id, current_rel],
        )
        .map_err(|error| {
            let _ = fs::rename(&destination, &source);
            error.to_string()
        })?;

    Ok(ToggleModResult {
        relative_path: next_rel,
        enabled: enable,
    })
}

pub(crate) fn quarantine_duplicate_copies(
    database_path: &Path,
    app_data_dir: &Path,
    keep_relative_path: &str,
    remove_relative_paths: &[String],
    expected_sha256: &str,
) -> Result<QuarantineDuplicatesResult, String> {
    if game_process::status() == "running" {
        return Err("game_is_running".into());
    }
    let _gate =
        mods_gate::acquire(database_path).map_err(|_| "mods_operation_in_progress".to_string())?;
    let connection = storage::open(database_path).map_err(|error| error.to_string())?;
    let (installation_id, mods_root) = latest_installation(&connection)?;
    quarantine_duplicate_copies_in_db(
        &connection,
        installation_id,
        &mods_root,
        app_data_dir,
        keep_relative_path,
        remove_relative_paths,
        expected_sha256,
    )
}

fn quarantine_duplicate_copies_in_db(
    connection: &rusqlite::Connection,
    installation_id: i64,
    mods_root: &Path,
    app_data_dir: &Path,
    keep_relative_path: &str,
    remove_relative_paths: &[String],
    expected_sha256: &str,
) -> Result<QuarantineDuplicatesResult, String> {
    let expected = expected_sha256.trim().to_ascii_lowercase();
    if expected.len() != 64 || !expected.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("invalid_expected_sha256".into());
    }
    if remove_relative_paths.is_empty() {
        return Err("no_duplicates_selected".into());
    }

    let keep_norm = keep_relative_path.trim().replace('\\', "/");
    let keep_abs = resolve_confined_file(mods_root, &keep_norm)?;
    let keep_hash = hash_sha256(&keep_abs)?;
    if keep_hash != expected {
        return Err("kept_file_changed".into());
    }

    let mut targets: Vec<(String, PathBuf)> = Vec::new();
    let mut seen = HashSet::new();
    seen.insert(keep_norm.to_ascii_lowercase());

    for raw in remove_relative_paths {
        let norm = raw.trim().replace('\\', "/");
        if norm.eq_ignore_ascii_case(&keep_norm) {
            return Err("cannot_remove_kept_copy".into());
        }
        if !seen.insert(norm.to_ascii_lowercase()) {
            continue;
        }
        let abs = resolve_confined_file(mods_root, &norm)?;
        let actual_hash = hash_sha256(&abs)?;
        if actual_hash != expected {
            return Err("duplicate_file_changed".into());
        }
        targets.push((norm, abs));
    }

    if targets.is_empty() {
        return Err("no_duplicates_selected".into());
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let quarantine_dir = app_data_dir
        .join("duplicate-quarantine")
        .join(format!("run-{stamp}"));
    fs::create_dir_all(&quarantine_dir)
        .map_err(|error| format!("quarantine_dir_failed: {error}"))?;

    let mut quarantined_count = 0usize;
    for (norm, abs) in &targets {
        let rel = validate_relative_path(norm)?;
        let dest = quarantine_dir.join(&rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("quarantine_mkdir_failed: {error}"))?;
        }
        // Copy + verify SHA-256 before removing original so cross-drive moves are 100% safe.
        fs::copy(abs, &dest).map_err(|error| format!("quarantine_copy_failed: {error}"))?;
        let copied_hash = hash_sha256(&dest)?;
        if copied_hash != expected {
            let _ = fs::remove_file(&dest);
            return Err("quarantine_verification_failed".into());
        }
        fs::remove_file(abs).map_err(|error| format!("quarantine_remove_failed: {error}"))?;
        let _ = connection.execute(
            "DELETE FROM local_files WHERE installation_id = ?1 AND relative_path = ?2",
            params![installation_id, norm],
        );
        quarantined_count += 1;
    }

    Ok(QuarantineDuplicatesResult {
        quarantined_count,
        quarantine_dir: quarantine_dir.to_string_lossy().to_string(),
        kept_path: keep_norm,
    })
}

#[cfg(test)]
mod tests {
    use tempfile::TempDir;

    use super::*;

    fn setup_db() -> (TempDir, rusqlite::Connection, i64, PathBuf) {
        let temp = TempDir::new().expect("temp dir");
        let db_path = temp.path().join("test.sqlite3");
        let mods_root = temp.path().join("Mods");
        fs::create_dir_all(&mods_root).expect("mods root");
        storage::initialize(&db_path).expect("init db");
        let conn = storage::open(&db_path).expect("open db");
        conn.execute(
            "INSERT INTO installations (platform, game_root, mods_root, game_version)
             VALUES ('windows', ?1, ?2, '1.113.297.1020')",
            params![
                temp.path().to_string_lossy().to_string(),
                mods_root.to_string_lossy().to_string()
            ],
        )
        .expect("insert installation");
        let id = conn.last_insert_rowid();
        conn.execute(
            "INSERT INTO scan_sessions (installation_id, mode, status) VALUES (?1, 'full', 'completed')",
            params![id],
        )
        .expect("scan session");
        (temp, conn, id, mods_root)
    }

    fn insert_local_file(
        conn: &rusqlite::Connection,
        installation_id: i64,
        rel: &str,
        enabled: i64,
    ) {
        conn.execute(
            "INSERT INTO local_files (installation_id, relative_path, file_kind, enabled, first_seen_scan_id, last_seen_scan_id, quick_fingerprint)
             VALUES (?1, ?2, 'package', ?3, 1, 1, 'qf')",
            params![installation_id, rel, enabled],
        )
        .expect("insert local file");
    }

    #[test]
    fn toggle_mod_disables_and_reenables_atomically() {
        let (_temp, conn, id, mods_root) = setup_db();
        let file = mods_root.join("Hair.package");
        fs::write(&file, b"hello-mod").expect("write mod");
        insert_local_file(&conn, id, "Hair.package", 1);

        let disabled = toggle_mod_enabled_in_db(&conn, id, &mods_root, "Hair.package", false)
            .expect("disable");
        assert_eq!(disabled.relative_path, "Hair.package.disabled");
        assert!(!disabled.enabled);
        assert!(!file.exists());
        assert!(mods_root.join("Hair.package.disabled").exists());

        let reenabled =
            toggle_mod_enabled_in_db(&conn, id, &mods_root, "Hair.package.disabled", true)
                .expect("enable");
        assert_eq!(reenabled.relative_path, "Hair.package");
        assert!(reenabled.enabled);
        assert!(file.exists());
    }

    #[test]
    fn toggle_mod_rejects_traversal() {
        let (_temp, conn, id, mods_root) = setup_db();
        let err = toggle_mod_enabled_in_db(&conn, id, &mods_root, "../secret.package", false)
            .expect_err("must reject traversal");
        assert_eq!(err, "invalid_relative_path");
    }

    #[test]
    fn quarantine_duplicates_keeps_one_and_backs_up_extras() {
        let (temp, conn, id, mods_root) = setup_db();
        let keep = mods_root.join("Keep.package");
        let dup = mods_root.join("Sub").join("Copy.package");
        fs::create_dir_all(dup.parent().unwrap()).expect("mkdir");
        fs::write(&keep, b"identical-bytes").expect("write keep");
        fs::write(&dup, b"identical-bytes").expect("write dup");
        insert_local_file(&conn, id, "Keep.package", 1);
        insert_local_file(&conn, id, "Sub/Copy.package", 1);

        let sha = hash_sha256(&keep).expect("sha");
        let app_data = temp.path().join("AppData");

        let res = quarantine_duplicate_copies_in_db(
            &conn,
            id,
            &mods_root,
            &app_data,
            "Keep.package",
            &["Sub/Copy.package".to_string()],
            &sha,
        )
        .expect("quarantine");

        assert_eq!(res.quarantined_count, 1);
        assert!(keep.exists());
        assert!(!dup.exists());
        assert!(PathBuf::from(&res.quarantine_dir)
            .join("Sub")
            .join("Copy.package")
            .exists());
    }

    #[test]
    fn quarantine_duplicates_refuses_hash_mismatch() {
        let (temp, conn, id, mods_root) = setup_db();
        let keep = mods_root.join("Keep.package");
        let other = mods_root.join("Different.package");
        fs::write(&keep, b"bytes-a").expect("write keep");
        fs::write(&other, b"bytes-b").expect("write other");
        let sha = hash_sha256(&keep).expect("sha");

        let err = quarantine_duplicate_copies_in_db(
            &conn,
            id,
            &mods_root,
            temp.path(),
            "Keep.package",
            &["Different.package".to_string()],
            &sha,
        )
        .expect_err("must refuse mismatch");
        assert_eq!(err, "duplicate_file_changed");
        assert!(other.exists());
    }
}
