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
