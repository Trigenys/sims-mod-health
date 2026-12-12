use std::{
    collections::{BTreeSet, HashMap},
    path::Path,
};

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;

use crate::{
    overview::load_registry_probes,
    registry::{
        configured_registry_url, ArtifactMatch, ArtifactResolution, HealthAssessment,
        RegistryArtifactProbe, RegistryClient,
    },
    storage,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LibrarySnapshot {
    pub(crate) has_installation: bool,
    pub(crate) installation_id: Option<i64>,
    pub(crate) game_version: Option<String>,
    pub(crate) mods_root: Option<String>,
    pub(crate) indexed_count: u64,
    pub(crate) items: Vec<LocalLibraryItem>,
    pub(crate) registry_state: String,
    #[serde(skip)]
    probes: Vec<RegistryArtifactProbe>,
    #[serde(skip)]
    registry_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalLibraryItem {
    pub(crate) id: i64,
    pub(crate) relative_path: String,
    pub(crate) file_kind: String,
    pub(crate) enabled: bool,
    pub(crate) parse_status: String,
    pub(crate) size_bytes: Option<i64>,
    pub(crate) embedded_version: Option<String>,
    pub(crate) creator_hint: Option<String>,
    pub(crate) identity: Option<ArtifactMatch>,
    pub(crate) identity_status: String,
    pub(crate) health: Option<HealthAssessment>,
    pub(crate) sha256: Option<String>,
    pub(crate) source_url: Option<String>,
}

pub(crate) fn load(database_path: &Path) -> Result<LibrarySnapshot, String> {
    let connection = storage::open(database_path).map_err(|error| error.to_string())?;

    let installation = connection
        .query_row(
            "SELECT id, game_version, mods_root
             FROM installations
             ORDER BY last_seen_at DESC, id DESC
             LIMIT 1",
            [],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                ))
            },
        )
        .optional()
        .map_err(|error| error.to_string())?;

    let Some((installation_id, game_version, mods_root)) = installation else {
        return Ok(LibrarySnapshot {
            has_installation: false,
            installation_id: None,
            game_version: None,
            mods_root: None,
            indexed_count: 0,
            items: Vec::new(),
            registry_state: "partial".into(),
            probes: Vec::new(),
            registry_url: String::new(),
        });
    };

    let items = load_items(&connection, installation_id).map_err(|error| error.to_string())?;

    Ok(LibrarySnapshot {
        has_installation: true,
        installation_id: Some(installation_id),
        game_version,
        mods_root: Some(mods_root),
        indexed_count: items.len() as u64,
        items,
        registry_state: "partial".into(),
        probes: load_registry_probes(&connection, installation_id, true)
            .map_err(|error| error.to_string())?
            .into_iter()
            .map(|binding| binding.probe)
            .collect(),
        registry_url: configured_registry_url(&connection),
    })
}

fn load_items(
    connection: &Connection,
    installation_id: i64,
) -> Result<Vec<LocalLibraryItem>, rusqlite::Error> {
    let mut statement = connection.prepare(
        "SELECT
            lf.id,
            lf.relative_path,
            lf.file_kind,
            lf.enabled,
            lf.parse_status,
            lf.size_bytes,
            la.embedded_version,
            la.creator_hint,
            hashes.sha256,
            sb.source_url
         FROM local_files lf
         LEFT JOIN local_artifacts la ON la.local_file_id = lf.id
         LEFT JOIN (
             SELECT local_file_id, MIN(value) AS sha256 FROM fingerprints
             WHERE kind = 'sha256' AND algorithm_version = 'sha256-v1'
             GROUP BY local_file_id HAVING COUNT(DISTINCT value) = 1
         ) hashes ON hashes.local_file_id = lf.id
         LEFT JOIN source_bindings sb ON sb.installation_id = lf.installation_id
             AND sb.sha256 = hashes.sha256
         WHERE lf.installation_id = ?1
         ORDER BY lower(lf.relative_path), lf.id",
    )?;

    let rows = statement.query_map([installation_id], |row| {
        Ok(LocalLibraryItem {
            id: row.get(0)?,
            relative_path: row.get(1)?,
            file_kind: row.get(2)?,
            enabled: row.get::<_, i64>(3)? != 0,
            parse_status: row.get(4)?,
            size_bytes: row.get(5)?,
            embedded_version: row.get(6)?,
            creator_hint: row.get(7)?,
            identity: None,
            identity_status: "unresolved".into(),
            health: None,
            sha256: row.get(8)?,
            source_url: row.get(9)?,
        })
    })?;

    rows.collect()
}

pub(crate) async fn enrich(snapshot: LibrarySnapshot) -> LibrarySnapshot {
    enrich_for_patch(snapshot, None).await
}

pub(crate) async fn enrich_for_patch(
    mut snapshot: LibrarySnapshot,
    target_patch: Option<&str>,
) -> LibrarySnapshot {
    if snapshot.probes.is_empty() {
        return snapshot;
    }
    let client = match RegistryClient::new(snapshot.registry_url.clone()) {
        Ok(client) => client,
        Err(_) => {
            snapshot.registry_state = "offline".into();
            return snapshot;
        }
    };
    let result = match client.check_ready().await {
        Ok(()) => client.resolve_artifacts(&snapshot.probes).await,
        Err(error) => Err(error),
    };
    match result {
        Ok(resolutions) => apply_resolutions(&mut snapshot.items, &resolutions),
        Err(error) => {
            snapshot.registry_state = if error.is_transport() {
                "offline"
            } else {
                "failure"
            }
            .into();
            return snapshot;
        }
    }

    snapshot.registry_state = "partial".into();
    let Some(patch) = target_patch
        .or(snapshot.game_version.as_deref())
        .filter(|value| !value.trim().is_empty())
    else {
        return snapshot;
    };
    let releases = snapshot
        .items
        .iter()
        .filter(|item| item.identity_status == "exact")
        .filter_map(|item| {
            item.identity
                .as_ref()
                .map(|identity| identity.release_id.clone())
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect::<Vec<_>>();
    if releases.is_empty() {
        return snapshot;
    }
    if let Ok(health) = client.evaluate_health(patch, &releases).await {
        apply_library_health(&mut snapshot.items, &health);
        if snapshot.items.iter().all(|item| item.health.is_some()) {
            snapshot.registry_state = "ready".into();
        }
    }
    snapshot
}

fn apply_library_health(items: &mut [LocalLibraryItem], assessments: &[HealthAssessment]) {
    let mut by_release = HashMap::new();
    for assessment in assessments {
        by_release
            .entry(assessment.release_id.as_str())
            .and_modify(|entry| *entry = None)
            .or_insert(Some(assessment));
    }
    for item in items {
        item.health = None;
        if item.identity_status != "exact" {
            continue;
        }
        let Some(identity) = &item.identity else {
            continue;
        };
        let Some(Some(assessment)) = by_release.get(identity.release_id.as_str()) else {
            continue;
        };
        if assessment.mod_id == identity.mod_id {
            item.health = Some((**assessment).clone());
        }
    }
}

fn apply_resolutions(items: &mut [LocalLibraryItem], resolutions: &[ArtifactResolution]) {
    let mut by_ref = HashMap::new();
    for resolution in resolutions {
        // Duplicate response refs must not authorize grouping.
        by_ref
            .entry(resolution.client_ref.as_str())
            .and_modify(|entry| *entry = None)
            .or_insert(Some(resolution));
    }
    for item in items {
        item.identity = None;
        item.identity_status = "unresolved".into();
        let key = item.id.to_string();
        let Some(Some(resolution)) = by_ref.get(key.as_str()) else {
            continue;
        };
        if resolution.status != "resolved" {
            if resolution.status == "ambiguous" {
                item.identity_status = "ambiguous".into();
            }
            continue;
        }
        let Some(selected) = resolution.selected_artifact_id.as_deref() else {
            continue;
        };
        let mut matches = resolution
            .matches
            .iter()
            .filter(|candidate| candidate.artifact_id == selected);
        let Some(matched) = matches.next() else {
            continue;
        };
        if matches.next().is_some() || matched.mod_id.is_empty() || matched.release_id.is_empty() {
            item.identity_status = "ambiguous".into();
            continue;
        }
        if matched.deterministic && matched.confidence == "exact" {
            item.identity_status = "exact".into();
        } else {
            item.identity_status = "probable".into();
        }
        item.identity = Some(matched.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::UpdateAssessment;
    use rusqlite::params;
    use tempfile::TempDir;

    #[test]
    fn empty_database_never_invents_library_items() {
        let temp = TempDir::new().expect("temp dir");
        let database = temp.path().join("library.sqlite3");

        let snapshot = load(&database).expect("load empty library");

        assert!(!snapshot.has_installation);
        assert_eq!(snapshot.indexed_count, 0);
        assert!(snapshot.items.is_empty());
    }

    #[test]
    fn library_rows_come_from_scanned_local_files() {
        let temp = TempDir::new().expect("temp dir");
        let database = temp.path().join("library.sqlite3");
        let connection = storage::open(&database).expect("open database");

        connection
            .execute(
                "INSERT INTO installations
                    (game_root, mods_root, platform, game_version, discovered_at, last_seen_at)
                 VALUES (?1, ?2, 'windows', '1.128.90.1030', 'now', 'now')",
                params![
                    r"C:\Users\Player\Documents\Electronic Arts\The Sims 4",
                    r"C:\Users\Player\Documents\Electronic Arts\The Sims 4\Mods"
                ],
            )
            .expect("insert installation");
        connection
            .execute(
                "INSERT INTO local_files
                    (installation_id, relative_path, file_kind, enabled, parse_status)
                 VALUES (1, 'Gameplay/ActuallyInstalled.package', 'package', 1, 'pending')",
                [],
            )
            .expect("insert local file");

        drop(connection);

        let snapshot = load(&database).expect("load library");

        assert!(snapshot.has_installation);
        assert_eq!(snapshot.indexed_count, 1);
        assert_eq!(
            snapshot.items[0].relative_path,
            "Gameplay/ActuallyInstalled.package"
        );
    }

    #[test]
    fn health_only_attaches_to_unambiguous_exact_matching_release() {
        let mut item = LocalLibraryItem {
            id: 1,
            relative_path: "example.package".into(),
            file_kind: "package".into(),
            enabled: true,
            parse_status: "parsed".into(),
            size_bytes: None,
            embedded_version: None,
            creator_hint: None,
            identity: Some(ArtifactMatch {
                artifact_id: "artifact-a".into(),
                release_id: "release-a".into(),
                mod_id: "mod-a".into(),
                confidence: "exact".into(),
                deterministic: true,
                mod_name: None,
                creator_name: None,
                release_version: None,
            }),
            identity_status: "exact".into(),
            health: None,
            sha256: None,
            source_url: None,
        };
        let assessment = HealthAssessment {
            release_id: "release-a".into(),
            mod_id: "mod-a".into(),
            state: "compatible".into(),
            compatibility_state: "compatible".into(),
            disputed: false,
            reason: "exact_patch_evidence".into(),
            update: UpdateAssessment::default(),
        };
        apply_library_health(std::slice::from_mut(&mut item), &[assessment.clone()]);
        assert!(item.health.is_some());
        apply_library_health(
            std::slice::from_mut(&mut item),
            &[assessment.clone(), assessment.clone()],
        );
        assert!(item.health.is_none());
        let mut mismatched = assessment.clone();
        mismatched.mod_id = "other-mod".into();
        apply_library_health(std::slice::from_mut(&mut item), &[mismatched]);
        assert!(item.health.is_none());
        item.identity_status = "probable".into();
        apply_library_health(std::slice::from_mut(&mut item), &[assessment]);
        assert!(item.health.is_none());
    }
}
