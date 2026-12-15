//! Explicitly reviewed manual installation. No automatic provider approval.
use std::{collections::BTreeMap, path::Path};

use rusqlite::{params, Transaction};
use serde::{Deserialize, Serialize};

use crate::{
    archive_engine, download_inbox, game_process,
    installation_plan::{self, Action, Plan, PlanRequest},
    mod_install_transaction::{self as transaction, Change},
    mods_gate, storage,
};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstallRequest {
    pub(crate) plan: PlanRequest,
    pub(crate) review_token: String,
    pub(crate) confirmed_source_and_dependencies: bool,
    pub(crate) confirmed_game_closed: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstallResult {
    pub(crate) transaction_id: String,
    pub(crate) changed_files: usize,
    pub(crate) rescan_required: bool,
}

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn game_closed() -> Result<(), String> {
    match game_process::status().as_str() {
        "not_detected" => Ok(()),
        "running" => Err("installation_game_running".into()),
        _ => Err("installation_game_status_unknown".into()),
    }
}

fn joined(prefix: &str, path: &str) -> Result<String, String> {
    if prefix.is_empty() {
        archive_engine::normalized_path(path)
    } else {
        archive_engine::normalized_path(&format!("{prefix}/{path}"))
    }
}

fn authorize(plan: &Plan, token: &str, source: bool, closed: bool) -> Result<(), String> {
    if !source || !closed {
        return Err("installation_confirmation_required".into());
    }
    if plan.blocked || token.is_empty() || token != plan.review_token {
        return Err("installation_review_changed".into());
    }
    Ok(())
}

pub(crate) fn install(
    db: &Path,
    app: &Path,
    request: InstallRequest,
) -> Result<InstallResult, String> {
    // All supported mutations and ownership edits share this database gate.
    let _gate = mods_gate::acquire(db)?;
    install_locked(db, app, request)
}

pub(crate) fn install_locked(
    db: &Path,
    app: &Path,
    request: InstallRequest,
) -> Result<InstallResult, String> {
    game_closed()?;
    let plan = installation_plan::preview(db, app, request.plan.clone())?;
    authorize(
        &plan,
        &request.review_token,
        request.confirmed_source_and_dependencies,
        request.confirmed_game_closed,
    )?;

    let connection = storage::open(db).map_err(error)?;
    let blocked: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM mod_install_journal
         WHERE state IN ('prepared','applying','rolling_back','recovery_required'))",
            [],
            |row| row.get(0),
        )
        .map_err(error)?;
    if blocked {
        return Err("installation_pending_recovery".into());
    }
    let stored: String = connection
        .query_row(
            "SELECT mods_root FROM installations WHERE id=?1",
            [plan.installation_id],
            |r| r.get(0),
        )
        .map_err(error)?;
    drop(connection);
    let live = transaction::canonical_dir(Path::new(&stored))?;
    let inspection = archive_engine::load(app, &plan.inbox_id, &plan.inspection_id)?;
    let (_, inbox, _) = download_inbox::verified_entry(app, &plan.inbox_id)?;
    let stage = download_inbox::checked_child(&inbox, &plan.inspection_id)?;
    let mut incoming = BTreeMap::new();
    for member in inspection.members {
        let path = joined(&request.plan.target_prefix, &member.relative_path)?;
        incoming.insert(path, (stage.join(member.staged_name), member.sha256));
    }
    let mut changes = Vec::new();
    let mut total_bytes = 0u64;
    for item in &plan.items {
        let path = transaction::target(&live, &item.relative_path)?;
        transaction::verify(&path, item.old_sha256.as_deref())?;
        if item.old_sha256.is_some() {
            if std::fs::canonicalize(&path).map_err(error)? != path {
                return Err("installation_target_alias".into());
            }
        }
        if item.action == Action::Keep {
            continue;
        }
        if item.old_sha256.is_some() {
            total_bytes = total_bytes
                .checked_add(download_inbox::safe_metadata(&path)?.len())
                .ok_or("installation_size_limit")?;
        }
        let staged = if let Some(new) = &item.new_sha256 {
            let (source, hash) = incoming
                .get(&item.relative_path)
                .ok_or("installation_missing_member")?;
            if new != hash {
                return Err("installation_member_mismatch".into());
            }
            transaction::verify(source, Some(new))?;
            total_bytes = total_bytes
                .checked_add(download_inbox::safe_metadata(source)?.len())
                .ok_or("installation_size_limit")?;
            Some(source.clone())
        } else {
            None
        };
        changes.push(Change {
            relative_path: item.relative_path.clone(),
            old_sha256: item.old_sha256.clone(),
            new_sha256: item.new_sha256.clone(),
            staged,
        });
    }
    if changes.is_empty() || total_bytes > 512 * 1024 * 1024 {
        return Err("installation_empty_or_size_limit".into());
    }
    game_closed()?;
    let id = transaction::prepare_locked(db, app, plan.installation_id, &changes)?;
    transaction::apply_locked(
        db,
        app,
        &id,
        |_, _| Ok(()),
        game_closed,
        |tx, _| finalize(tx, &plan),
    )?;
    Ok(InstallResult {
        transaction_id: id,
        changed_files: changes.len(),
        rescan_required: true,
    })
}

// Called in the same SQL transaction as the journal completion marker.
// A failure rolls metadata back and triggers filesystem recovery.
fn finalize(tx: &Transaction<'_>, plan: &Plan) -> Result<(), String> {
    let count = tx.execute(
        "UPDATE ownership_manifests SET revision=revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1 AND installation_id=?2 AND revision=?3",
        params![plan.manifest_id, plan.installation_id, plan.revision],
    ).map_err(error)?;
    if count != 1 {
        return Err("installation_manifest_changed".into());
    }
    for item in &plan.items {
        if item.action == Action::Keep {
            continue;
        }
        let path_key = archive_engine::normalized_path(&item.relative_path)?.to_lowercase();
        match item.action {
            Action::Add => {
                let new = item
                    .new_sha256
                    .as_deref()
                    .ok_or("installation_missing_hash")?;
                tx.execute(
                    "INSERT INTO ownership_members (manifest_id,path_key,relative_path,sha256,role)
                     VALUES (?1,?2,?3,?4,'exclusive')",
                    params![plan.manifest_id, path_key, item.relative_path, new],
                )
                .map_err(error)?;
            }
            Action::Replace | Action::Remove => {
                let old = item
                    .old_sha256
                    .as_deref()
                    .ok_or("installation_missing_hash")?;
                let count = if item.action == Action::Replace {
                    let new = item
                        .new_sha256
                        .as_deref()
                        .ok_or("installation_missing_hash")?;
                    tx.execute(
                        "UPDATE ownership_members SET sha256=?4 WHERE manifest_id=?1 AND path_key=?2
                         AND sha256=?3 AND role='exclusive'",
                        params![plan.manifest_id,path_key,old,new],
                    ).map_err(error)?
                } else {
                    tx.execute(
                        "DELETE FROM ownership_members WHERE manifest_id=?1 AND path_key=?2
                         AND sha256=?3 AND role='exclusive'",
                        params![plan.manifest_id, path_key, old],
                    )
                    .map_err(error)?
                };
                if count != 1 {
                    return Err("installation_ownership_changed".into());
                }
            }
            _ => return Err("installation_invalid_action".into()),
        }
        // Old cached fingerprints and parse results must never be shown as
        // current. A full scan repopulates these entries after success.
        tx.execute(
            "DELETE FROM local_files WHERE installation_id=?1 AND relative_path=?2",
            params![plan.installation_id, item.relative_path],
        )
        .map_err(error)?;
    }
    Ok(())
}

pub(crate) fn recover(db: &Path, app: &Path, id: &str, confirmed: bool) -> Result<(), String> {
    if !confirmed {
        return Err("installation_confirmation_required".into());
    }
    transaction::recover_live(db, app, id, game_closed)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_changed_plan_and_missing_confirmation() {
        let mut plan = Plan {
            installation_id: 1,
            manifest_id: 1,
            revision: 1,
            inbox_id: "a".into(),
            inspection_id: "b".into(),
            items: vec![],
            ignored_archive_entries: vec![],
            blocked: false,
            review_token: "expected".into(),
            requires_live_validation: true,
        };
        assert!(authorize(&plan, "expected", true, true).is_ok());
        assert!(authorize(&plan, "other", true, true).is_err());
        assert!(authorize(&plan, "expected", false, true).is_err());
        assert!(authorize(&plan, "expected", true, false).is_err());
        plan.blocked = true;
        assert!(authorize(&plan, "expected", true, true).is_err());
    }

    #[test]
    fn finalization_updates_ownership_and_invalidates_only_touched_index() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("db.sqlite");
        let mut connection = storage::open(&db).unwrap();
        connection.execute_batch(
            "INSERT INTO installations(id,game_root,mods_root,platform,discovered_at,last_seen_at)
                VALUES(1,'game','mods','windows','now','now');
             INSERT INTO ownership_manifests(id,installation_id,name,updated_at)
                VALUES(1,1,'Mod','now');
             INSERT INTO local_files(id,installation_id,relative_path,file_kind)
                VALUES(1,1,'core.package','package'),(2,1,'unrelated.package','package');"
        ).unwrap();
        let old = "a".repeat(64);
        let new = "b".repeat(64);
        connection
            .execute(
                "INSERT INTO ownership_members(manifest_id,path_key,relative_path,sha256,role)
                VALUES(1,'core.package','core.package',?1,'exclusive')",
                [&old],
            )
            .unwrap();
        let plan = Plan {
            installation_id: 1,
            manifest_id: 1,
            revision: 1,
            inbox_id: "a".into(),
            inspection_id: "b".into(),
            ignored_archive_entries: vec![],
            blocked: false,
            review_token: "expected".into(),
            requires_live_validation: true,
            items: vec![installation_plan::PlanItem {
                relative_path: "core.package".into(),
                action: Action::Replace,
                old_sha256: Some(old.clone()),
                new_sha256: Some(new.clone()),
                reason: "fixture",
            }],
        };
        let tx = connection.transaction().unwrap();
        finalize(&tx, &plan).unwrap();
        tx.rollback().unwrap();
        let observed: String = connection
            .query_row(
                "SELECT sha256 FROM ownership_members WHERE manifest_id=1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(observed, old);
        let tx = connection.transaction().unwrap();
        finalize(&tx, &plan).unwrap();
        tx.commit().unwrap();
        let observed: String = connection
            .query_row(
                "SELECT sha256 FROM ownership_members WHERE manifest_id=1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(observed, new);
        let remaining: String = connection
            .query_row("SELECT relative_path FROM local_files", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(remaining, "unrelated.package");
    }
}
