//! Rehearsal uses an isolated copied subset of Mods, never the active root.
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use rusqlite::params;
use serde::Serialize;

use crate::{
    archive_engine, download_inbox,
    installation_plan::{self, Action, PlanRequest},
    mod_install_transaction::{self as transaction, Change},
    mods_gate, storage,
};

const MAX_COPY_BYTES: u64 = 512 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RehearsalResult {
    changed_files: usize,
    preserved_files: usize,
    copied_bytes: u64,
    transaction_id: String,
    sandbox_removed: bool,
}

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn joined(prefix: &str, path: &str) -> Result<String, String> {
    if prefix.is_empty() {
        archive_engine::normalized_path(path)
    } else {
        archive_engine::normalized_path(&format!("{prefix}/{path}"))
    }
}

fn reserve_bytes(total: &mut u64, path: &Path) -> Result<(), String> {
    let metadata = download_inbox::safe_metadata(path)?;
    if !metadata.is_file() {
        return Err("rehearsal_invalid_file".into());
    }
    *total = total
        .checked_add(metadata.len())
        .ok_or("rehearsal_size_limit")?;
    if *total > MAX_COPY_BYTES {
        return Err("rehearsal_size_limit".into());
    }
    Ok(())
}

pub(crate) fn run(db: &Path, app: &Path, request: PlanRequest) -> Result<RehearsalResult, String> {
    // Retain the real database gate across the fresh preview, source checks
    // and sandbox execution. The sandbox uses its own separate database lock.
    let _gate = mods_gate::acquire(db)?;
    let plan = installation_plan::preview(db, app, request.clone())?;
    if plan.blocked {
        return Err("rehearsal_blocked_plan".into());
    }
    let inspection = archive_engine::load(app, &request.inbox_id, &request.inspection_id)?;
    let (_, inbox, _) = download_inbox::verified_entry(app, &request.inbox_id)?;
    let stage = download_inbox::checked_child(&inbox, &request.inspection_id)?;
    let c = storage::open(db).map_err(error)?;
    let stored: String = c
        .query_row(
            "SELECT mods_root FROM installations WHERE id=?1",
            [request.installation_id],
            |r| r.get(0),
        )
        .map_err(error)?;
    let live = transaction::canonical_dir(Path::new(&stored))?;
    let app = transaction::canonical_dir(app)?;
    if app.starts_with(&live) || live.starts_with(&app) {
        return Err("rehearsal_root_overlap".into());
    }
    let mut incoming = BTreeMap::new();
    for member in inspection.members {
        let path = joined(&request.target_prefix, &member.relative_path)?;
        incoming.insert(path, (stage.join(member.staged_name), member.sha256));
    }
    let mut copied_bytes = 0u64;
    let mut preserved_files = 0usize;
    for item in &plan.items {
        let source = transaction::target(&live, &item.relative_path)?;
        transaction::verify(&source, item.old_sha256.as_deref())?;
        if item.old_sha256.is_some() {
            reserve_bytes(&mut copied_bytes, &source)?;
        }
        if item.action == Action::Keep {
            preserved_files += 1;
            continue;
        }
        if let Some(new) = &item.new_sha256 {
            let (path, hash) = incoming
                .get(&item.relative_path)
                .ok_or("rehearsal_missing_member")?;
            if hash != new {
                return Err("rehearsal_member_mismatch".into());
            }
            transaction::verify(path, Some(new))?;
            reserve_bytes(&mut copied_bytes, path)?;
        }
    }

    let base = app.join("installation-rehearsals");
    match fs::create_dir(&base) {
        Ok(()) => (),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
        Err(e) => return Err(error(e)),
    }
    let base = transaction::canonical_dir(&base)?;
    if base.parent() != Some(app.as_path()) {
        return Err("rehearsal_root_overlap".into());
    }
    let (_, sandbox) = download_inbox::allocate(&base)?;
    let result = execute_copy(
        &sandbox,
        &live,
        &plan,
        &incoming,
        copied_bytes,
        preserved_files,
    );
    // The sandbox is created by this invocation, and only its contents are
    // owned by rehearsal. Do not follow an externally replaced root.
    let removed = transaction::canonical_dir(&sandbox).ok().as_deref() == Some(sandbox.as_path())
        && fs::remove_dir_all(&sandbox).is_ok();
    result.map(|mut value| {
        value.sandbox_removed = removed;
        value
    })
}

fn execute_copy(
    sandbox: &Path,
    live: &Path,
    plan: &installation_plan::Plan,
    incoming: &BTreeMap<String, (PathBuf, String)>,
    copied_bytes: u64,
    preserved_files: usize,
) -> Result<RehearsalResult, String> {
    let mods = sandbox.join("Mods");
    let app = sandbox.join("app");
    fs::create_dir(&mods).map_err(error)?;
    fs::create_dir(&app).map_err(error)?;
    let mods = transaction::canonical_dir(&mods)?;
    let db = app.join("rehearsal.sqlite");
    let c = storage::open(&db).map_err(error)?;
    c.execute(
        "INSERT INTO installations (id, game_root, mods_root, platform, discovered_at, last_seen_at)
         VALUES (1,'rehearsal',?1,'windows','now','now')",
        params![mods.to_str().ok_or("rehearsal_non_utf8")?],
    ).map_err(error)?;
    drop(c);
    let mut changes = Vec::new();
    for item in &plan.items {
        let path = archive_engine::normalized_path(&item.relative_path)?;
        let destination = mods.join(&path);
        fs::create_dir_all(destination.parent().ok_or("rehearsal_invalid_path")?).map_err(error)?;
        if let Some(old) = &item.old_sha256 {
            let source = transaction::target(live, &path)?;
            transaction::copy_verified(&source, &destination, old)?;
        }
        if item.action == Action::Keep {
            continue;
        }
        let staged = if item.new_sha256.is_some() {
            Some(
                incoming
                    .get(&item.relative_path)
                    .ok_or("rehearsal_missing_member")?
                    .0
                    .clone(),
            )
        } else {
            None
        };
        changes.push(Change {
            relative_path: path,
            old_sha256: item.old_sha256.clone(),
            new_sha256: item.new_sha256.clone(),
            staged,
        });
    }
    if changes.is_empty() {
        return Err("rehearsal_no_changes".into());
    }
    let id = transaction::prepare(&db, &app, 1, &changes)?;
    transaction::apply(&db, &app, &id, |_, _| Ok(()))?;
    for item in &plan.items {
        let path = transaction::target(&mods, &item.relative_path)?;
        let expected = if item.action == Action::Keep {
            &item.old_sha256
        } else {
            &item.new_sha256
        };
        transaction::verify(&path, expected.as_deref())?;
        transaction::verify(
            &transaction::target(live, &item.relative_path)?,
            item.old_sha256.as_deref(),
        )?;
    }
    Ok(RehearsalResult {
        changed_files: changes.len(),
        preserved_files,
        copied_bytes,
        transaction_id: id,
        sandbox_removed: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use installation_plan::{Plan, PlanItem};
    use sha2::{Digest, Sha256};
    fn digest(bytes: &[u8]) -> String {
        format!("{:x}", Sha256::digest(bytes))
    }

    #[test]
    fn copied_plan_runs_transaction_and_keeps_real_mods_unchanged() {
        let temp = tempfile::TempDir::new().unwrap();
        let live = temp.path().join("live");
        let sandbox = temp.path().join("sandbox");
        fs::create_dir(&live).unwrap();
        fs::create_dir(&sandbox).unwrap();
        let live = transaction::canonical_dir(&live).unwrap();
        fs::write(live.join("core.package"), b"old").unwrap();
        fs::write(live.join("shared.package"), b"shared").unwrap();
        fs::write(live.join("obsolete.package"), b"obsolete").unwrap();
        fs::write(live.join("unrelated.package"), b"unrelated").unwrap();
        let staged = temp.path().join("incoming");
        fs::write(&staged, b"new").unwrap();
        let make = |path: &str, action, old: Option<&[u8]>, new: Option<&[u8]>| PlanItem {
            relative_path: path.into(),
            action,
            old_sha256: old.map(digest),
            new_sha256: new.map(digest),
            reason: "fixture",
        };
        let plan = Plan {
            installation_id: 1,
            manifest_id: 1,
            revision: 1,
            inbox_id: "1".into(),
            inspection_id: "2".into(),
            items: vec![
                make("core.package", Action::Replace, Some(b"old"), Some(b"new")),
                make("extra.package", Action::Add, None, Some(b"new")),
                make("obsolete.package", Action::Remove, Some(b"obsolete"), None),
                make("shared.package", Action::Keep, Some(b"shared"), None),
            ],
            ignored_archive_entries: vec![],
            blocked: false,
            review_token: String::new(),
            requires_live_validation: true,
        };
        let incoming = BTreeMap::from([
            ("core.package".into(), (staged.clone(), digest(b"new"))),
            ("extra.package".into(), (staged, digest(b"new"))),
        ]);
        let result = execute_copy(&sandbox, &live, &plan, &incoming, 0, 1).unwrap();
        assert_eq!(result.changed_files, 3);
        assert_eq!(fs::read(sandbox.join("Mods/core.package")).unwrap(), b"new");
        assert!(!sandbox.join("Mods/obsolete.package").exists());
        assert_eq!(fs::read(live.join("core.package")).unwrap(), b"old");
        assert_eq!(
            fs::read(live.join("obsolete.package")).unwrap(),
            b"obsolete"
        );
        assert_eq!(
            fs::read(live.join("unrelated.package")).unwrap(),
            b"unrelated"
        );
        assert!(!live.join("extra.package").exists());
    }
}
