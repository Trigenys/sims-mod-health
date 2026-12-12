//! Persistent preparation only. Ready for review is not permission to install.
use crate::{archive_engine, download_inbox, storage, work_pool};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

const MAX_BATCH: usize = 500;
const NETWORK_WORKERS: usize = 3;
static RUNNING: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManualRequest {
    filename: String,
    size_bytes: u64,
    modified_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct JobView {
    id: i64,
    filename: String,
    source_kind: String,
    state: String,
    attempts: i64,
    inbox_id: Option<String>,
    inspection_id: Option<String>,
    error: Option<String>,
    target_patch: Option<String>,
}

struct Job {
    id: i64,
    filename: String,
    source_kind: String,
    size_bytes: Option<u64>,
    modified_ms: Option<u64>,
    source_url: Option<String>,
    expected_sha256: Option<String>,
    inbox_id: Option<String>,
}

struct RunGuard;
impl Drop for RunGuard {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::Release);
    }
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn connection(db: &Path) -> Result<Connection, String> {
    let c = storage::open(db).map_err(err)?;
    c.execute_batch("PRAGMA synchronous = FULL;").map_err(err)?;
    Ok(c)
}

fn key(parts: &[&str]) -> String {
    let mut hash = Sha256::new();
    for part in parts {
        hash.update((part.len() as u64).to_le_bytes());
        hash.update(part.as_bytes());
    }
    format!("{:x}", hash.finalize())
}

pub(crate) fn enqueue_manual(db: &Path, requests: Vec<ManualRequest>) -> Result<(), String> {
    if requests.is_empty() || requests.len() > MAX_BATCH {
        return Err("bulk_batch_limit".into());
    }
    let mut c = connection(db)?;
    let tx = c
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    for r in requests {
        if !download_inbox::valid_name(&r.filename)
            || r.size_bytes == 0
            || r.size_bytes > 256 * 1024 * 1024
            || r.modified_ms > i64::MAX as u64
        {
            return Err("bulk_invalid_candidate".into());
        }
        let source_key = key(&[
            "manual",
            &r.filename,
            &r.size_bytes.to_string(),
            &r.modified_ms.to_string(),
        ]);
        tx.execute(
            "INSERT INTO bulk_prepare_jobs (source_key, source_kind, filename, size_bytes, modified_ms, state, updated_at)
             VALUES (?1,'manual',?2,?3,?4,'queued',strftime('%Y-%m-%dT%H:%M:%fZ','now'))
             ON CONFLICT(source_key) DO NOTHING",
            params![source_key, r.filename, r.size_bytes as i64, r.modified_ms as i64],
        ).map_err(err)?;
    }
    tx.commit().map_err(err)
}

// Explicit public GitHub release links only. Never persist signed CDN links,
// credentials, query tokens or an arbitrary URL. No provider bypass.
pub(crate) fn enqueue_github(
    db: &Path,
    filename: String,
    url: String,
    sha256: String,
) -> Result<(), String> {
    enqueue_github_scoped(db, filename, url, sha256, None)
}

pub(crate) fn enqueue_github_scoped(
    db: &Path,
    filename: String,
    url: String,
    sha256: String,
    scope: Option<(i64, &str)>,
) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "bulk_invalid_source")?;
    let parts: Vec<_> = parsed
        .path_segments()
        .ok_or("bulk_invalid_source")?
        .collect();
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("github.com")
        || parsed.port().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || parts.len() != 6
        || parts.iter().any(|p| p.is_empty())
        || parts[2] != "releases"
        || parts[3] != "download"
        || !download_inbox::valid_name(&filename)
        || sha256.len() != 64
        || !sha256.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err("bulk_invalid_source".into());
    }
    let hash = sha256.to_ascii_lowercase();
    let (installation_id, target_patch) = match scope {
        Some((id, patch)) => (Some(id), Some(patch)),
        None => (None, None),
    };
    let source_key = key(&[
        "github_releases",
        parsed.as_str(),
        &hash,
        &filename,
        &installation_id.map(|id| id.to_string()).unwrap_or_default(),
        target_patch.unwrap_or(""),
    ]);
    // Preserve deduplication for legacy unscoped jobs.
    let source_key = if scope.is_none() {
        key(&["github_releases", parsed.as_str(), &hash, &filename])
    } else {
        source_key
    };
    connection(db)?.execute(
        "INSERT INTO bulk_prepare_jobs (source_key, source_kind, filename, source_url, expected_sha256, target_installation_id, target_patch, state, updated_at)
         VALUES (?1,'github_releases',?2,?3,?4,?5,?6,'queued',strftime('%Y-%m-%dT%H:%M:%fZ','now'))
         ON CONFLICT(source_key) DO NOTHING",
        params![source_key, filename, parsed.as_str(), hash, installation_id, target_patch],
    ).map_err(err)?;
    Ok(())
}

pub(crate) fn enqueue_staged(db: &Path, app: &Path, ids: Vec<String>) -> Result<(), String> {
    if ids.is_empty() || ids.len() > MAX_BATCH {
        return Err("bulk_batch_limit".into());
    }
    // Validate bytes outside the SQLite write lock.
    let mut entries = Vec::new();
    for id in ids {
        let (entry, _, _) = download_inbox::verified_entry(app, &id)?;
        entries.push(entry);
    }
    let mut c = connection(db)?;
    let tx = c
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    for entry in entries {
        if tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM bulk_prepare_jobs WHERE inbox_id=?1)",
                [&entry.id],
                |r| r.get::<_, bool>(0),
            )
            .map_err(err)?
        {
            continue;
        }
        tx.execute(
            "INSERT INTO bulk_prepare_jobs (source_key,source_kind,filename,inbox_id,state,updated_at)
             VALUES (?1,'staged',?2,?3,'queued',strftime('%Y-%m-%dT%H:%M:%fZ','now'))
             ON CONFLICT(source_key) DO NOTHING",
            params![key(&["staged",&entry.id]), entry.filename, entry.id],
        ).map_err(err)?;
    }
    tx.commit().map_err(err)
}

fn claim(db: &Path) -> Result<Option<Job>, String> {
    let mut c = connection(db)?;
    let tx = c
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let job = tx.query_row(
        "SELECT id,filename,source_kind,size_bytes,modified_ms,source_url,expected_sha256,inbox_id
         FROM bulk_prepare_jobs WHERE state='queued' ORDER BY id LIMIT 1", [],
        |r| Ok(Job { id:r.get(0)?, filename:r.get(1)?, source_kind:r.get(2)?, size_bytes:r.get::<_,Option<i64>>(3)?.map(|n| n as u64),
            modified_ms:r.get::<_,Option<i64>>(4)?.map(|n| n as u64), source_url:r.get(5)?, expected_sha256:r.get(6)?, inbox_id:r.get(7)? }),
    ).optional().map_err(err)?;
    if let Some(job) = &job {
        tx.execute(
            "UPDATE bulk_prepare_jobs SET state='running',attempts=attempts+1,error=NULL,
            updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1 AND state='queued'",
            [job.id],
        )
        .map_err(err)?;
    }
    tx.commit().map_err(err)?;
    Ok(job)
}

fn checkpoint(db: &Path, id: i64, inbox: &str) -> Result<(), String> {
    let n = connection(db)?.execute(
        "UPDATE bulk_prepare_jobs SET inbox_id=?2,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1 AND state='running'", params![id,inbox],
    ).map_err(err)?;
    if n != 1 {
        return Err("bulk_checkpoint_conflict".into());
    }
    Ok(())
}

fn finish(db: &Path, id: i64, result: Result<String, String>) -> Result<(), String> {
    let (state, inspection, error) = match result {
        Ok(id) => ("ready_for_review", Some(id), None),
        Err(error) => ("failed", None, Some(error)),
    };
    let n = connection(db)?
        .execute(
            "UPDATE bulk_prepare_jobs SET state=?2,inspection_id=?3,error=?4,
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1 AND state='running'",
            params![id, state, inspection, error],
        )
        .map_err(err)?;
    if n != 1 {
        return Err("bulk_finish_conflict".into());
    }
    Ok(())
}

async fn process(db: &Path, app: &Path, job: Job) -> Result<String, String> {
    let id = job.id;
    let inbox = match job.inbox_id {
        Some(id) => id,
        None => {
            let entry = if job.source_kind == "manual" {
                let root = app.to_path_buf();
                let size = job.size_bytes.ok_or("bulk_invalid_candidate")?;
                let modified = job.modified_ms.ok_or("bulk_invalid_candidate")?;
                tauri::async_runtime::spawn_blocking(move || {
                    work_pool::local(|| download_inbox::import(&root, job.filename, size, modified))
                })
                .await
                .map_err(err)??
            } else if job.source_kind == "github_releases" {
                download_inbox::download(
                    app,
                    job.filename,
                    job.source_url.ok_or("bulk_invalid_source")?,
                    job.expected_sha256,
                )
                .await?
            } else {
                return Err("bulk_missing_inbox".into());
            };
            checkpoint(db, id, &entry.id)?;
            entry.id
        }
    };
    let root = app.to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| {
            archive_engine::inspect(&root, &inbox).map(|result| result.inspection_id)
        })
    })
    .await
    .map_err(err)?
}

async fn worker(db: PathBuf, app: PathBuf) -> Result<(), String> {
    // Limit a run even when new work is continuously submitted.
    for _ in 0..MAX_BATCH {
        let Some(job) = claim(&db)? else {
            break;
        };
        let id = job.id;
        let result = process(&db, &app, job).await;
        finish(&db, id, result)?;
    }
    Ok(())
}

pub(crate) async fn run(db: PathBuf, app: PathBuf) -> Result<(), String> {
    if RUNNING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("bulk_already_running".into());
    }
    let _guard = RunGuard;
    let mut handles = Vec::new();
    for _ in 0..NETWORK_WORKERS {
        handles.push(tauri::async_runtime::spawn(worker(db.clone(), app.clone())));
    }
    let mut error = None;
    for handle in handles {
        match handle.await {
            Ok(Ok(())) => (),
            Ok(Err(e)) => error = Some(e),
            Err(e) => error = Some(e.to_string()),
        }
    }
    match error {
        Some(e) => Err(e),
        None => Ok(()),
    }
}

pub(crate) fn recover(db: &Path) -> Result<(), String> {
    connection(db)?
        .execute(
            "UPDATE bulk_prepare_jobs SET state='queued',error='bulk_interrupted',
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE state='running'",
            [],
        )
        .map_err(err)?;
    Ok(())
}

pub(crate) fn list(db: &Path) -> Result<Vec<JobView>, String> {
    let c = connection(db)?;
    let mut statement = c
        .prepare(
            "SELECT id,filename,source_kind,state,attempts,inbox_id,inspection_id,error,target_patch
         FROM bulk_prepare_jobs ORDER BY id DESC LIMIT 5000",
        )
        .map_err(err)?;
    let rows = statement
        .query_map([], |r| {
            Ok(JobView {
                id: r.get(0)?,
                filename: r.get(1)?,
                source_kind: r.get(2)?,
                state: r.get(3)?,
                attempts: r.get(4)?,
                inbox_id: r.get(5)?,
                inspection_id: r.get(6)?,
                error: r.get(7)?,
                target_patch: r.get(8)?,
            })
        })
        .map_err(err)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(err)
}

// A scoped download may be prepared before the target game version exists,
// but must not be used by the installer until a fresh scan and local
// version-file observation agree with that target.
pub(crate) fn validate_install_scope(
    c: &Connection,
    installation_id: i64,
    inbox_id: &str,
) -> Result<(), String> {
    let mut statement = c
        .prepare(
            "SELECT target_installation_id,target_patch FROM bulk_prepare_jobs WHERE inbox_id=?1
         AND (target_installation_id IS NOT NULL OR target_patch IS NOT NULL)",
        )
        .map_err(err)?;
    let scopes = statement
        .query_map([inbox_id], |r| {
            Ok((r.get::<_, Option<i64>>(0)?, r.get::<_, Option<String>>(1)?))
        })
        .map_err(err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(err)?;
    if scopes.is_empty() {
        return Ok(());
    }
    let (root, stored): (String, Option<String>) = c
        .query_row(
            "SELECT game_root,game_version FROM installations WHERE id=?1",
            [installation_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(err)?;
    for (id, patch) in scopes {
        if id != Some(installation_id) || patch.is_none() || patch != stored {
            return Err("target_patch_not_installed_or_scan_required".into());
        }
    }
    match crate::game::inspect_manual_path(Path::new(&root)) {
        crate::game::ManualInspection::Available { installation } => match installation.version {
            crate::game::VersionState::Available { version }
                if Some(version.normalized.as_str()) == stored.as_deref() =>
            {
                Ok(())
            }
            _ => Err("target_patch_not_installed_or_scan_required".into()),
        },
        _ => Err("target_patch_not_installed_or_scan_required".into()),
    }
}

pub(crate) fn inspection(
    db: &Path,
    app: &Path,
    id: i64,
) -> Result<archive_engine::Inspection, String> {
    let c = connection(db)?;
    let (inbox, inspection): (String, String) = c.query_row(
        "SELECT inbox_id, inspection_id FROM bulk_prepare_jobs WHERE id=?1 AND state='ready_for_review'",
        [id], |r| Ok((r.get(0)?, r.get(1)?)),
    ).optional().map_err(err)?.ok_or("bulk_not_ready")?;
    archive_engine::load(app, &inbox, &inspection)
}

pub(crate) fn change_state(db: &Path, id: i64, action: &str) -> Result<(), String> {
    let (old, new) = match action {
        "pause" => ("queued", "paused"),
        "resume" => ("paused", "queued"),
        "retry" => ("failed", "queued"),
        _ => return Err("bulk_invalid_action".into()),
    };
    let n = connection(db)?.execute(
        "UPDATE bulk_prepare_jobs SET state=?3,error=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?1 AND state=?2", params![id,old,new],
    ).map_err(err)?;
    if n != 1 {
        return Err("bulk_state_changed".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn request(name: &str) -> ManualRequest {
        ManualRequest {
            filename: name.into(),
            size_bytes: 10,
            modified_ms: 20,
        }
    }
    #[test]
    fn duplicate_submission_and_exclusive_claim() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("db.sqlite");
        enqueue_manual(
            &db,
            vec![request("a.zip"), request("a.zip"), request("b.zip")],
        )
        .unwrap();
        let first = claim(&db).unwrap().unwrap();
        let second = claim(&db).unwrap().unwrap();
        assert_ne!(first.id, second.id);
        assert!(claim(&db).unwrap().is_none());
        assert_eq!(list(&db).unwrap().len(), 2);
    }
    #[test]
    fn interrupted_job_keeps_checkpoint_and_failure_does_not_block_next() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("db.sqlite");
        enqueue_manual(&db, vec![request("a.zip"), request("b.zip")]).unwrap();
        let first = claim(&db).unwrap().unwrap();
        checkpoint(&db, first.id, "123-4-5").unwrap();
        recover(&db).unwrap();
        let resumed = claim(&db).unwrap().unwrap();
        assert_eq!(resumed.id, first.id);
        assert_eq!(resumed.inbox_id.as_deref(), Some("123-4-5"));
        finish(&db, resumed.id, Err("bad_archive".into())).unwrap();
        let second = claim(&db).unwrap().unwrap();
        finish(&db, second.id, Ok("inspection".into())).unwrap();
        change_state(&db, first.id, "retry").unwrap();
        assert_eq!(claim(&db).unwrap().unwrap().id, first.id);
        assert!(change_state(&db, second.id, "retry").is_err());
    }
    #[test]
    fn source_policy_rejects_tokens_and_arbitrary_hosts() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("db.sqlite");
        let hash = "a".repeat(64);
        for url in [
            "https://example.com/a.zip",
            "https://github.com/o/r/releases/download/v/a.zip?token=secret",
        ] {
            assert!(enqueue_github(&db, "a.zip".into(), url.into(), hash.clone()).is_err());
        }
        enqueue_github(
            &db,
            "a.zip".into(),
            "https://github.com/o/r/releases/download/v/a.zip".into(),
            hash,
        )
        .unwrap();
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn scoped_download_rejects_wrong_patch_or_installation() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("db.sqlite");
        let c = connection(&db).unwrap();
        c.execute_batch(
            "INSERT INTO installations(id,game_root,mods_root,platform,game_version,discovered_at,last_seen_at)
                VALUES(1,'game','mods','windows','1.119.0.0','now','now'),
                      (2,'game2','mods2','windows','1.128.0.0','now','now');"
        ).unwrap();
        enqueue_github_scoped(
            &db,
            "mod.zip".into(),
            "https://github.com/o/r/releases/download/v/mod.zip".into(),
            "a".repeat(64),
            Some((1, "1.128.0.0")),
        )
        .unwrap();
        c.execute("UPDATE bulk_prepare_jobs SET inbox_id='1-2-3'", [])
            .unwrap();
        assert!(validate_install_scope(&c, 1, "1-2-3").is_err());
        assert!(validate_install_scope(&c, 2, "1-2-3").is_err());
        assert!(validate_install_scope(&c, 1, "unscoped").is_ok());
    }
}
