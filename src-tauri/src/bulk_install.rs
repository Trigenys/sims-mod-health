//! Batch review and serial commits. Suggestions are never authorization.
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use serde::Serialize;

use crate::{
    archive_engine, bulk_prepare,
    installation_plan::{self, Plan, PlanRequest},
    live_installation::{self, InstallRequest, InstallResult},
    mods_gate, ownership, storage, work_pool,
};

const MAX_BATCH: usize = 100;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Suggestion {
    job_id: i64,
    request: Option<PlanRequest>,
    manifest_name: Option<String>,
    reason: &'static str,
}

fn path_key(path: &str) -> Result<String, String> {
    Ok(archive_engine::normalized_path(path)?.to_lowercase())
}

fn match_manifest<'a>(
    manifests: &'a [ownership::OwnershipManifest],
    paths: &[String],
) -> Option<(&'a ownership::OwnershipManifest, String)> {
    // Match exact relative paths, including a common destination prefix.
    // Require at least one exclusive match and no competing manifest claim.
    let mut claims: BTreeMap<String, Vec<(i64, bool)>> = BTreeMap::new();
    for manifest in manifests {
        for member in &manifest.members {
            if let Ok(key) = path_key(&member.relative_path) {
                claims
                    .entry(key)
                    .or_default()
                    .push((manifest.id, member.role == "exclusive"));
            }
        }
    }
    let mut candidates = BTreeMap::new();
    for manifest in manifests {
        if manifest.members.iter().any(|member| !member.index_matches) {
            continue;
        }
        let mut prefixes = BTreeSet::new();
        for member in manifest.members.iter().filter(|m| m.role == "exclusive") {
            let Ok(old) = path_key(&member.relative_path) else {
                continue;
            };
            for path in paths {
                let Ok(new) = path_key(path) else {
                    continue;
                };
                if old == new {
                    prefixes.insert(String::new());
                } else if old.ends_with(&format!("/{new}")) {
                    let prefix_length = member
                        .relative_path
                        .replace('\\', "/")
                        .split('/')
                        .count()
                        .saturating_sub(path.split('/').count());
                    let prefix = member
                        .relative_path
                        .replace('\\', "/")
                        .split('/')
                        .take(prefix_length)
                        .collect::<Vec<_>>()
                        .join("/");
                    prefixes.insert(prefix);
                }
            }
        }
        for prefix in prefixes {
            let mut matched = false;
            let mut conflict = false;
            for path in paths {
                let destination = if prefix.is_empty() {
                    path.clone()
                } else {
                    format!("{prefix}/{path}")
                };
                let Ok(key) = path_key(&destination) else {
                    conflict = true;
                    break;
                };
                if let Some(owners) = claims.get(&key) {
                    for (id, exclusive) in owners {
                        if *id != manifest.id {
                            conflict = true;
                        } else if *exclusive {
                            matched = true;
                        }
                    }
                }
            }
            if matched && !conflict {
                candidates.insert((manifest.id, prefix), manifest);
                if candidates.len() > 1 {
                    return None;
                }
            }
        }
    }
    if candidates.len() != 1 {
        return None;
    }
    candidates
        .into_iter()
        .next()
        .map(|((_, prefix), manifest)| (manifest, prefix))
}

pub(crate) fn suggestions(
    db: &Path,
    app: &Path,
    installation_id: i64,
    jobs: Vec<i64>,
) -> Result<Vec<Suggestion>, String> {
    if jobs.is_empty()
        || jobs.len() > MAX_BATCH
        || jobs.iter().collect::<BTreeSet<_>>().len() != jobs.len()
    {
        return Err("bulk_install_batch_limit".into());
    }
    let manifests = ownership::list(db, installation_id)?;
    Ok(work_pool::map(&jobs, |job_id| {
        let inspection = match bulk_prepare::inspection(db, app, *job_id) {
            Ok(inspection) => inspection,
            Err(_) => {
                return Suggestion {
                    job_id: *job_id,
                    request: None,
                    manifest_name: None,
                    reason: "inspection_unavailable",
                }
            }
        };
        let paths = inspection
            .members
            .iter()
            .map(|m| m.relative_path.clone())
            .collect::<Vec<_>>();
        let Some((manifest, prefix)) = match_manifest(&manifests, &paths) else {
            return Suggestion {
                job_id: *job_id,
                request: None,
                manifest_name: None,
                reason: "no_unique_manifest",
            };
        };
        Suggestion {
            job_id: *job_id,
            request: Some(PlanRequest {
                installation_id,
                manifest_id: manifest.id,
                expected_revision: manifest.revision,
                inbox_id: inspection.inbox_id,
                inspection_id: inspection.inspection_id,
                target_prefix: prefix,
                complete_replacement: false,
            }),
            manifest_name: Some(manifest.name.clone()),
            reason: "unique_path_overlap",
        }
    }))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PreviewOutcome {
    index: usize,
    plan: Option<Plan>,
    error: Option<String>,
}

fn validate_batch(requests: &[PlanRequest]) -> Result<(), String> {
    if requests.is_empty() || requests.len() > MAX_BATCH {
        return Err("bulk_install_batch_limit".into());
    }
    let mut manifests = BTreeSet::new();
    let mut archives = BTreeSet::new();
    for request in requests {
        if request.installation_id != requests[0].installation_id
            || !manifests.insert(request.manifest_id)
            || !archives.insert(request.inbox_id.as_str())
        {
            return Err("bulk_install_duplicate_or_mixed_scope".into());
        }
    }
    Ok(())
}

pub(crate) fn previews(
    db: &Path,
    app: &Path,
    requests: Vec<PlanRequest>,
) -> Result<Vec<PreviewOutcome>, String> {
    validate_batch(&requests)?;
    let indexed = requests.into_iter().enumerate().collect::<Vec<_>>();
    Ok(work_pool::map(
        &indexed,
        |(index, request)| match installation_plan::preview(db, app, request.clone()) {
            Ok(plan) => PreviewOutcome {
                index: *index,
                plan: Some(plan),
                error: None,
            },
            Err(error) => PreviewOutcome {
                index: *index,
                plan: None,
                error: Some(error),
            },
        },
    ))
}

// Conservative: any equal or ancestor path across different plans is a conflict,
// even if a member is KEEP. Do not silently order conflicting mods.
fn disjoint(plans: &[Plan]) -> Result<(), String> {
    let mut owners: BTreeMap<String, usize> = BTreeMap::new();
    for (index, plan) in plans.iter().enumerate() {
        for item in &plan.items {
            let key = path_key(&item.relative_path)?;
            if owners.get(&key).is_some_and(|owner| *owner != index) {
                return Err("bulk_install_path_conflict".into());
            }
            let mut prefix = key.as_str();
            while let Some((parent, _)) = prefix.rsplit_once('/') {
                if owners.get(parent).is_some_and(|owner| *owner != index) {
                    return Err("bulk_install_path_conflict".into());
                }
                prefix = parent;
            }
            let child = format!("{key}/");
            if owners
                .range(child.clone()..)
                .take_while(|(path, _)| path.starts_with(&child))
                .any(|(_, owner)| *owner != index)
            {
                return Err("bulk_install_path_conflict".into());
            }
            owners.insert(key, index);
        }
    }
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstallOutcome {
    manifest_id: i64,
    state: &'static str,
    result: Option<InstallResult>,
    error: Option<String>,
}

pub(crate) fn install(
    db: &Path,
    app: &Path,
    requests: Vec<InstallRequest>,
) -> Result<Vec<InstallOutcome>, String> {
    let scope = requests.iter().map(|r| r.plan.clone()).collect::<Vec<_>>();
    validate_batch(&scope)?;
    let _gate = mods_gate::acquire(db)?;
    let plans = work_pool::map(&scope, |request| {
        installation_plan::preview(db, app, request.clone())
    })
    .into_iter()
    .collect::<Result<Vec<_>, _>>()?;
    for (plan, request) in plans.iter().zip(&requests) {
        if plan.blocked
            || plan.review_token != request.review_token
            || !request.confirmed_game_closed
            || !request.confirmed_source_and_dependencies
        {
            return Err("bulk_install_review_changed".into());
        }
    }
    disjoint(&plans)?;
    let mut outcomes = Vec::new();
    let mut stop = false;
    for request in requests {
        let manifest_id = request.plan.manifest_id;
        if stop {
            outcomes.push(InstallOutcome {
                manifest_id,
                state: "not_attempted",
                result: None,
                error: None,
            });
            continue;
        }
        match live_installation::install_locked(db, app, request) {
            Ok(result) => outcomes.push(InstallOutcome {
                manifest_id,
                state: "installed",
                result: Some(result),
                error: None,
            }),
            Err(error) => {
                let pending = storage::open(db).ok().and_then(|c| c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM mod_install_journal WHERE state IN ('prepared','applying','rolling_back','recovery_required'))",
                    [], |row| row.get::<_, bool>(0)).ok()).unwrap_or(true);
                // Continue only after a fully rolled back operation. Other
                // errors may signal changed game or inventory conditions.
                stop = pending || !error.starts_with("transaction_rolled_back:");
                outcomes.push(InstallOutcome {
                    manifest_id,
                    state: "failed",
                    result: None,
                    error: Some(error),
                });
            }
        }
    }
    Ok(outcomes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ownership::{ManifestMember, OwnershipManifest};

    fn manifest(id: i64, path: &str) -> OwnershipManifest {
        OwnershipManifest {
            id,
            installation_id: 1,
            name: format!("Mod {id}"),
            revision: 1,
            members: vec![ManifestMember {
                relative_path: path.into(),
                sha256: "a".repeat(64),
                role: "exclusive".into(),
                index_matches: true,
            }],
        }
    }

    #[test]
    fn only_unique_existing_path_overlap_is_suggested() {
        let manifests = vec![
            manifest(1, "Folder/core.package"),
            manifest(2, "other.package"),
        ];
        let (matched, prefix) = match_manifest(&manifests, &["core.package".into()]).unwrap();
        assert_eq!(matched.id, 1);
        assert_eq!(prefix, "Folder");
        assert!(match_manifest(&manifests, &["unknown.package".into()]).is_none());
        let ambiguous = vec![manifest(1, "A/core.package"), manifest(2, "B/core.package")];
        assert!(match_manifest(&ambiguous, &["core.package".into()]).is_none());
    }

    #[test]
    fn batch_rejects_duplicate_manifests_and_mixed_installations() {
        let request = PlanRequest {
            installation_id: 1,
            manifest_id: 1,
            expected_revision: 1,
            inbox_id: "one".into(),
            inspection_id: "inspection".into(),
            target_prefix: String::new(),
            complete_replacement: false,
        };
        let mut other = request.clone();
        other.inbox_id = "two".into();
        assert!(validate_batch(&[request.clone(), other.clone()]).is_err());
        other.manifest_id = 2;
        assert!(validate_batch(&[request.clone(), other.clone()]).is_ok());
        other.installation_id = 2;
        assert!(validate_batch(&[request, other]).is_err());
    }

    #[test]
    fn conflicts_include_case_and_file_directory_aliases() {
        let plan = |id, path: &str| Plan {
            installation_id: 1,
            manifest_id: id,
            revision: 1,
            inbox_id: id.to_string(),
            inspection_id: "inspection".into(),
            items: vec![installation_plan::PlanItem {
                relative_path: path.into(),
                action: installation_plan::Action::Add,
                old_sha256: None,
                new_sha256: Some("b".repeat(64)),
                reason: "fixture",
            }],
            ignored_archive_entries: vec![],
            blocked: false,
            review_token: "token".into(),
            requires_live_validation: true,
        };
        assert!(disjoint(&[plan(1, "Core.package"), plan(2, "core.package")]).is_err());
        assert!(disjoint(&[
            plan(1, "core.package"),
            plan(2, "Core.package/other.package")
        ])
        .is_err());
        assert!(disjoint(&[plan(1, "A/core.package"), plan(2, "B/core.package")]).is_ok());
    }
}

// This is a deliberately isolated Windows acceptance fixture, not a game
// compatibility test. Every byte is generated here and never executed.
#[cfg(all(test, windows))]
mod acceptance {
    use super::*;
    use crate::scanner::{self, ScanMode, ScanStatus, ScannerControl};
    use rusqlite::params;
    use sha2::{Digest, Sha256};
    use std::{
        fs,
        io::{Cursor, Write},
        time::Instant,
    };
    use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

    fn sha(bytes: &[u8]) -> String {
        format!("{:x}", Sha256::digest(bytes))
    }

    fn zip_bytes(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        for (name, bytes) in entries {
            writer.start_file(*name, options).unwrap();
            writer.write_all(bytes).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    fn package(id: u32, revision: u32) -> Vec<u8> {
        let mut bytes = vec![0u8; 96];
        bytes[..4].copy_from_slice(b"DBPF");
        for (offset, value) in [(4, 2u32), (8, 1), (36, 1), (40, 100), (44, 32)] {
            bytes[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
        }
        bytes.extend_from_slice(&revision.to_le_bytes());
        // Flags, resource type/group, instance high/low, offset, sizes.
        for value in [0u32, 0x545a6b4a, 0, 0, id, 96, 4, 4] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        bytes
    }

    fn write_inbox(app: &Path, id: &str, filename: &str, bytes: &[u8]) {
        let job = app.join("download-inbox").join(id);
        fs::create_dir_all(&job).unwrap();
        fs::write(job.join("payload"), bytes).unwrap();
        let marker = serde_json::json!({
            "id": id, "filename": filename, "sizeBytes": bytes.len(),
            "sha256": sha(bytes), "sourceKind": "manual", "integrity": "observed_only"
        });
        fs::write(job.join("entry.json"), serde_json::to_vec(&marker).unwrap()).unwrap();
    }

    #[test]
    #[ignore = "dedicated Windows 100-mod acceptance gate"]
    fn hundred_distinct_mods_scan_prepare_review_install_rescan() {
        let started = Instant::now();
        let temp = tempfile::TempDir::new().unwrap();
        let app = temp.path().join("app");
        let game = temp.path().join("The Sims 4");
        let mods = game.join("Mods");
        let db = app.join("acceptance.sqlite");
        fs::create_dir_all(&app).unwrap();
        fs::create_dir_all(&mods).unwrap();
        fs::write(game.join("GameVersion.txt"), "1.128.90.1030").unwrap();
        storage::initialize(&db).unwrap();

        let mut ids = Vec::new();
        let mut expected = BTreeMap::new();
        let mut originals = Vec::new();
        let unrelated = package(1001, 1);
        fs::write(mods.join("unrelated.package"), &unrelated).unwrap();
        for n in 1..=100u32 {
            let folder = format!("Mod{n:03}");
            let core = format!("{folder}/core{n:03}.package");
            let obsolete = format!("{folder}/obsolete{n:03}.ts4script");
            let extra = format!("{folder}/new{n:03}.ts4script");
            let old = package(n, 1);
            let new = package(n, 2);
            let old_script = zip_bytes(&[("old.pyc", format!("old-{n}").as_bytes())]);
            let new_script = zip_bytes(&[("new.pyc", format!("new-{n}").as_bytes())]);
            fs::create_dir_all(mods.join(&folder)).unwrap();
            fs::write(mods.join(&core), &old).unwrap();
            fs::write(mods.join(&obsolete), &old_script).unwrap();
            fs::write(mods.join(&folder).join("settings.cfg"), format!("keep-{n}")).unwrap();
            originals.push((core.clone(), sha(&old), obsolete.clone(), sha(&old_script)));
            let archive = zip_bytes(&[(core.as_str(), &new), (extra.as_str(), &new_script)]);
            let id = format!("123-{n}-0");
            write_inbox(&app, &id, &format!("mod{n:03}.zip"), &archive);
            ids.push(id);
            expected.insert(core, sha(&new));
            expected.insert(extra, sha(&new_script));
        }
        let control = ScannerControl::default();
        let first = scanner::scan_path(&db, &game, ScanMode::Full, &control, |_| {}).unwrap();
        assert_eq!(first.status, ScanStatus::Completed);
        assert_eq!(first.files_seen, 201);
        let c = storage::open(&db).unwrap();
        let installation_id: i64 = c
            .query_row("SELECT id FROM installations", [], |r| r.get(0))
            .unwrap();
        for (n, (core, old, obsolete, script)) in originals.iter().enumerate() {
            let mut members = Vec::new();
            for (path, hash) in [(core, old), (obsolete, script)] {
                let file_id: i64 = c
                    .query_row(
                        "SELECT id FROM local_files WHERE installation_id=?1 AND relative_path=?2",
                        params![installation_id, path],
                        |r| r.get(0),
                    )
                    .unwrap();
                members.push(serde_json::json!({"fileId": file_id, "relativePath": path,
                    "sha256": hash, "role": "exclusive"}));
            }
            let request = serde_json::from_value(serde_json::json!({
                "installationId": installation_id, "manifestId": null,
                "expectedRevision": null, "name": format!("Mod{:03}", n+1), "members": members
            }))
            .unwrap();
            ownership::save(&db, request).unwrap();
        }
        drop(c);
        let scanned_at = Instant::now();

        bulk_prepare::enqueue_staged(&db, &app, ids).unwrap();
        tauri::async_runtime::block_on(bulk_prepare::run(db.clone(), app.clone())).unwrap();
        let c = storage::open(&db).unwrap();
        let jobs =
            {
                let mut statement = c.prepare(
                "SELECT id FROM bulk_prepare_jobs WHERE state='ready_for_review' ORDER BY id"
            ).unwrap();
                let rows = statement.query_map([], |row| row.get::<_, i64>(0)).unwrap();
                rows.collect::<Result<Vec<_>, _>>().unwrap()
            };
        drop(c);
        assert_eq!(jobs.len(), 100);
        let prepared_at = Instant::now();

        let suggestions = suggestions(&db, &app, installation_id, jobs).unwrap();
        let plans = suggestions
            .into_iter()
            .map(|suggestion| {
                let mut request = suggestion.request.expect("unique ownership match");
                request.complete_replacement = true;
                request
            })
            .collect::<Vec<_>>();
        let previews = previews(&db, &app, plans.clone()).unwrap();
        assert_eq!(previews.len(), 100);
        let requests = previews
            .into_iter()
            .map(|preview| {
                let plan = preview.plan.expect("plan preview");
                assert!(!plan.blocked);
                assert_eq!(plan.items.len(), 3);
                InstallRequest {
                    plan: plans[preview.index].clone(),
                    review_token: plan.review_token,
                    confirmed_source_and_dependencies: true,
                    confirmed_game_closed: true,
                }
            })
            .collect::<Vec<_>>();
        let reviewed_at = Instant::now();

        let outcomes = install(&db, &app, requests).unwrap();
        assert_eq!(outcomes.len(), 100);
        for outcome in outcomes {
            assert_eq!(outcome.state, "installed", "{:?}", outcome.error);
            assert_eq!(outcome.result.unwrap().changed_files, 3);
        }
        let installed_at = Instant::now();
        let second =
            scanner::scan_path(&db, &game, ScanMode::Incremental, &control, |_| {}).unwrap();
        assert_eq!(second.status, ScanStatus::Completed);
        assert_eq!(second.files_seen, 201);
        for (path, hash) in expected {
            assert_eq!(sha(&fs::read(mods.join(path)).unwrap()), hash);
        }
        for (n, (_, _, obsolete, _)) in originals.into_iter().enumerate() {
            assert!(!mods.join(obsolete).exists());
            assert_eq!(
                fs::read_to_string(mods.join(format!("Mod{:03}/settings.cfg", n + 1))).unwrap(),
                format!("keep-{}", n + 1)
            );
        }
        assert_eq!(fs::read(mods.join("unrelated.package")).unwrap(), unrelated);
        assert!(crate::mod_install_transaction::pending(&db)
            .unwrap()
            .is_empty());
        let manifests = ownership::list(&db, installation_id).unwrap();
        assert_eq!(manifests.len(), 100);
        assert!(manifests.iter().all(|m| m.revision == 2
            && m.members.len() == 2
            && m.members.iter().all(|member| member.index_matches)));
        println!("SMH_ACCEPTANCE mods=100 mutations=300 preserved=101 scan_ms={} prepare_ms={} review_ms={} install_ms={} rescan_ms={} total_ms={}",
            scanned_at.duration_since(started).as_millis(),
            prepared_at.duration_since(scanned_at).as_millis(),
            reviewed_at.duration_since(prepared_at).as_millis(),
            installed_at.duration_since(reviewed_at).as_millis(),
            installed_at.elapsed().as_millis(), started.elapsed().as_millis());
    }
}
