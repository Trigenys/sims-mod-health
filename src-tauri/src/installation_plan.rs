use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{
    archive_engine::{self, ArchiveMember},
    ownership, storage,
};

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlanRequest {
    pub(crate) installation_id: i64,
    pub(crate) manifest_id: i64,
    pub(crate) expected_revision: i64,
    pub(crate) inbox_id: String,
    pub(crate) inspection_id: String,
    // Empty = Mods root. No guessed removal of archive wrapper folders.
    pub(crate) target_prefix: String,
    pub(crate) complete_replacement: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Action {
    Add,
    Replace,
    Remove,
    Keep,
    Blocked,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlanItem {
    pub(crate) relative_path: String,
    pub(crate) action: Action,
    pub(crate) old_sha256: Option<String>,
    pub(crate) new_sha256: Option<String>,
    pub(crate) reason: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Plan {
    pub(crate) installation_id: i64,
    pub(crate) manifest_id: i64,
    pub(crate) revision: i64,
    pub(crate) inbox_id: String,
    pub(crate) inspection_id: String,
    pub(crate) items: Vec<PlanItem>,
    pub(crate) ignored_archive_entries: Vec<String>,
    pub(crate) blocked: bool,
    pub(crate) review_token: String,
    // A digest binds the reviewed preview; live installation still revalidates.
    pub(crate) requires_live_validation: bool,
}

fn key(path: &str) -> Result<String, String> {
    Ok(archive_engine::normalized_path(path)?.to_lowercase())
}

fn make_items(
    old: &[ownership::ManifestMember],
    other_claims: &BTreeSet<String>,
    inventory: &BTreeSet<String>,
    new: &[ArchiveMember],
    prefix: &str,
    complete: bool,
) -> Result<Vec<PlanItem>, String> {
    let mut old_by_path = BTreeMap::new();
    for member in old {
        if old_by_path
            .insert(key(&member.relative_path)?, member)
            .is_some()
        {
            return Err("plan_duplicate_old_member".into());
        }
    }
    let mut incoming = BTreeMap::new();
    for member in new {
        let path = if prefix.is_empty() {
            member.relative_path.clone()
        } else {
            format!("{prefix}/{}", member.relative_path)
        };
        let path = archive_engine::normalized_path(&path)?;
        if incoming.insert(key(&path)?, (path, member)).is_some() {
            return Err("plan_duplicate_new_member".into());
        }
    }
    let mut result = Vec::new();
    for (path_key, (path, member)) in &incoming {
        let old = old_by_path.get(path_key).copied();
        let nested_script =
            path.to_ascii_lowercase().ends_with(".ts4script") && path.split('/').count() > 2;
        let prefix_collision = inventory.iter().chain(incoming.keys()).any(|other| {
            other != path_key
                && (other.starts_with(&format!("{path_key}/"))
                    || path_key.starts_with(&format!("{other}/")))
        });
        let (action, reason) = match old {
            _ if nested_script => (Action::Blocked, "script_path_too_deep"),
            _ if prefix_collision => (Action::Blocked, "file_directory_collision"),
            Some(old) if !old.index_matches => (Action::Blocked, "stale_old_member"),
            Some(old) if old.sha256 == member.sha256 && old.relative_path == *path => {
                (Action::Keep, "same_content")
            }
            Some(old) if old.role != "exclusive" || other_claims.contains(path_key) => {
                (Action::Blocked, "protected_member")
            }
            Some(old) if old.relative_path != *path => (Action::Blocked, "case_or_path_alias"),
            Some(_) => (Action::Replace, "exclusive_member"),
            None if inventory.contains(path_key) || other_claims.contains(path_key) => {
                (Action::Blocked, "unowned_collision")
            }
            None => (Action::Add, "new_member"),
        };
        result.push(PlanItem {
            relative_path: path.clone(),
            action,
            old_sha256: old.map(|member| member.sha256.clone()),
            new_sha256: Some(member.sha256.clone()),
            reason,
        });
    }
    for (path_key, old) in old_by_path {
        if incoming.contains_key(&path_key) {
            continue;
        }
        let (action, reason) = if !old.index_matches {
            (Action::Blocked, "stale_old_member")
        } else if old.role != "exclusive" || other_claims.contains(&path_key) {
            (Action::Keep, "protected_member")
        } else if complete {
            (Action::Remove, "reviewed_complete_replacement")
        } else {
            (Action::Keep, "replacement_completeness_unconfirmed")
        };
        result.push(PlanItem {
            relative_path: old.relative_path.clone(),
            action,
            old_sha256: Some(old.sha256.clone()),
            new_sha256: None,
            reason,
        });
    }
    result.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));
    Ok(result)
}

pub(crate) fn preview(
    database: &Path,
    app_data: &Path,
    request: PlanRequest,
) -> Result<Plan, String> {
    let inspection = archive_engine::load(app_data, &request.inbox_id, &request.inspection_id)?;
    let manifests = ownership::list(database, request.installation_id)?;
    let manifest = manifests
        .iter()
        .find(|manifest| {
            manifest.id == request.manifest_id && manifest.revision == request.expected_revision
        })
        .ok_or("plan_stale_manifest")?;
    let mut other_claims = BTreeSet::new();
    for other in manifests.iter().filter(|other| other.id != manifest.id) {
        for member in &other.members {
            other_claims.insert(key(&member.relative_path)?);
        }
    }
    let connection = storage::open(database).map_err(|e| e.to_string())?;
    crate::bulk_prepare::validate_install_scope(
        &connection,
        request.installation_id,
        &request.inbox_id,
    )?;
    let mut statement = connection
        .prepare("SELECT relative_path FROM local_files WHERE installation_id = ?1")
        .map_err(|e| e.to_string())?;
    let paths = statement
        .query_map([request.installation_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut inventory = BTreeSet::new();
    for path in paths {
        inventory.insert(key(&path.map_err(|e| e.to_string())?)?);
    }
    let items = make_items(
        &manifest.members,
        &other_claims,
        &inventory,
        &inspection.members,
        &request.target_prefix,
        request.complete_replacement,
    )?;
    let blocked = items.iter().any(|item| item.action == Action::Blocked);
    let mut plan = Plan {
        installation_id: request.installation_id,
        manifest_id: manifest.id,
        revision: manifest.revision,
        inbox_id: request.inbox_id,
        inspection_id: request.inspection_id,
        items,
        ignored_archive_entries: inspection.ignored,
        blocked,
        review_token: String::new(),
        requires_live_validation: true,
    };
    let scope: (String, Option<String>) = connection
        .query_row(
            "SELECT mods_root, game_version FROM installations WHERE id = ?1",
            [request.installation_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|error| error.to_string())?;
    let reviewed = serde_json::to_vec(&(
        &plan,
        scope,
        &inspection.archive_sha256,
        &request.target_prefix,
        request.complete_replacement,
    ))
    .map_err(|error| error.to_string())?;
    plan.review_token = format!("{:x}", Sha256::digest(reviewed));
    Ok(plan)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn old(path: &str, role: &str) -> ownership::ManifestMember {
        ownership::ManifestMember {
            relative_path: path.into(),
            sha256: "a".repeat(64),
            role: role.into(),
            index_matches: true,
        }
    }
    fn new(path: &str) -> ArchiveMember {
        ArchiveMember {
            relative_path: path.into(),
            sha256: "b".repeat(64),
            size_bytes: 10,
            staged_name: "0.package".into(),
        }
    }
    #[test]
    fn plan_preserves_shared_and_unconfirmed_old_files() {
        let old = [
            old("core.package", "exclusive"),
            old("obsolete.package", "exclusive"),
            old("shared.package", "shared"),
        ];
        let incoming = [new("core.package"), new("extra.package")];
        let result = make_items(
            &old,
            &BTreeSet::new(),
            &BTreeSet::new(),
            &incoming,
            "",
            false,
        )
        .unwrap();
        assert_eq!(
            result.iter().map(|item| &item.action).collect::<Vec<_>>(),
            vec![&Action::Replace, &Action::Add, &Action::Keep, &Action::Keep]
        );
        let result = make_items(
            &old,
            &BTreeSet::new(),
            &BTreeSet::new(),
            &incoming,
            "",
            true,
        )
        .unwrap();
        assert_eq!(result[2].action, Action::Remove);
        assert_eq!(result[3].action, Action::Keep);
    }
    #[test]
    fn rejects_unowned_collision_and_stale_member() {
        let mut stale = old("core.package", "exclusive");
        stale.index_matches = false;
        let result = make_items(
            &[stale],
            &BTreeSet::new(),
            &BTreeSet::from(["other.package".into()]),
            &[new("core.package"), new("other.package")],
            "",
            true,
        )
        .unwrap();
        assert!(result.iter().all(|item| item.action == Action::Blocked));
    }
}
