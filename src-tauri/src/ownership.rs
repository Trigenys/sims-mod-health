use std::{collections::HashSet, path::Path};

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

use crate::storage;

const MAX_MEMBERS: usize = 5000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum MemberRole {
    Exclusive,
    Shared,
    Preserve,
}

impl MemberRole {
    fn as_str(self) -> &'static str {
        match self {
            Self::Exclusive => "exclusive",
            Self::Shared => "shared",
            Self::Preserve => "preserve",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MemberInput {
    file_id: i64,
    relative_path: String,
    sha256: String,
    role: MemberRole,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SaveManifestRequest {
    installation_id: i64,
    manifest_id: Option<i64>,
    expected_revision: Option<i64>,
    name: String,
    members: Vec<MemberInput>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManifestMember {
    pub(crate) relative_path: String,
    pub(crate) sha256: String,
    pub(crate) role: String,
    pub(crate) index_matches: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OwnershipManifest {
    pub(crate) id: i64,
    pub(crate) installation_id: i64,
    pub(crate) name: String,
    pub(crate) revision: i64,
    pub(crate) members: Vec<ManifestMember>,
}

fn valid_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

// This is a conservative collision key, not a filesystem canonicalization.
// The installer must also check actual Windows path aliases/reparse points.
fn path_key(value: &str) -> Result<String, String> {
    let normalized = value.replace('\\', "/");
    if normalized.len() > 4096
        || normalized.split('/').any(|part| {
            part.is_empty()
                || part == "."
                || part == ".."
                || part.ends_with('.')
                || part.ends_with(' ')
                || part
                    .chars()
                    .any(|c| c.is_control() || "<>:\"|?*".contains(c))
        })
    {
        return Err("ownership_invalid_path".into());
    }
    Ok(normalized.to_lowercase())
}

fn sql_error(error: rusqlite::Error) -> String {
    error.to_string()
}

pub(crate) fn save(database: &Path, request: SaveManifestRequest) -> Result<i64, String> {
    let _gate = crate::mods_gate::acquire(database)?;
    let mut connection = storage::open(database).map_err(|error| error.to_string())?;
    save_in(&mut connection, request)
}

fn save_in(connection: &mut Connection, request: SaveManifestRequest) -> Result<i64, String> {
    let name = request.name.trim();
    if name.is_empty()
        || name.chars().count() > 160
        || name.chars().any(char::is_control)
        || request.members.is_empty()
        || request.members.len() > MAX_MEMBERS
    {
        return Err("ownership_invalid_manifest".into());
    }
    let tx = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(sql_error)?;
    let id = match (request.manifest_id, request.expected_revision) {
        (None, None) => {
            tx.execute(
                "INSERT INTO ownership_manifests (installation_id, name, updated_at)
                 VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
                params![request.installation_id, name],
            )
            .map_err(sql_error)?;
            tx.last_insert_rowid()
        }
        (Some(id), Some(revision)) => {
            let count = tx
                .execute(
                    "UPDATE ownership_manifests SET name = ?1, revision = revision + 1,
                        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                     WHERE id = ?2 AND installation_id = ?3 AND revision = ?4",
                    params![name, id, request.installation_id, revision],
                )
                .map_err(sql_error)?;
            if count != 1 {
                return Err("ownership_stale_revision".into());
            }
            tx.execute("DELETE FROM ownership_members WHERE manifest_id = ?1", [id])
                .map_err(sql_error)?;
            id
        }
        _ => return Err("ownership_stale_revision".into()),
    };

    let mut seen = HashSet::new();
    for member in &request.members {
        let key = path_key(&member.relative_path)?;
        if !seen.insert(key.clone()) || !valid_hash(&member.sha256) {
            return Err("ownership_invalid_member".into());
        }
        let current: Option<String> = tx
            .query_row(
                "SELECT MIN(f.value) FROM local_files lf
                 JOIN fingerprints f ON f.local_file_id = lf.id
                 WHERE lf.id = ?1 AND lf.installation_id = ?2 AND lf.relative_path = ?3
                   AND lf.file_kind IN ('package', 'ts4script')
                   AND f.kind = 'sha256' AND f.algorithm_version = 'sha256-v1'
                 GROUP BY lf.id HAVING COUNT(DISTINCT f.value) = 1",
                params![
                    member.file_id,
                    request.installation_id,
                    member.relative_path
                ],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql_error)?;
        if current.as_deref() != Some(member.sha256.as_str()) {
            return Err("ownership_stale_member".into());
        }

        // Any exclusive claim must be alone. Even a stale claim is retained
        // until explicitly reviewed; it cannot silently transfer ownership.
        let conflict: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM ownership_members m
                 JOIN ownership_manifests h ON h.id = m.manifest_id
                 WHERE h.installation_id = ?1 AND h.id != ?2 AND m.path_key = ?3
                   AND (m.role = 'exclusive' OR ?4 = 'exclusive'))",
                params![request.installation_id, id, key, member.role.as_str()],
                |row| row.get(0),
            )
            .map_err(sql_error)?;
        if conflict {
            return Err("ownership_conflict".into());
        }
        tx.execute(
            "INSERT INTO ownership_members (manifest_id, path_key, relative_path, sha256, role)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                id,
                key,
                member.relative_path,
                member.sha256,
                member.role.as_str()
            ],
        )
        .map_err(sql_error)?;
    }

    tx.commit().map_err(sql_error)?;
    Ok(id)
}

pub(crate) fn list(
    database: &Path,
    installation_id: i64,
) -> Result<Vec<OwnershipManifest>, String> {
    let mut connection = storage::open(database).map_err(|error| error.to_string())?;
    let tx = connection.transaction().map_err(sql_error)?;
    let mut manifests = {
        let mut statement = tx
            .prepare(
                "SELECT id, name, revision FROM ownership_manifests
                 WHERE installation_id = ?1 ORDER BY name, id",
            )
            .map_err(sql_error)?;
        let rows = statement
            .query_map([installation_id], |row| {
                Ok(OwnershipManifest {
                    id: row.get(0)?,
                    installation_id,
                    name: row.get(1)?,
                    revision: row.get(2)?,
                    members: Vec::new(),
                })
            })
            .map_err(sql_error)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(sql_error)?
    };

    let mut statement = tx
        .prepare(
            "SELECT m.relative_path, m.sha256, m.role,
                EXISTS(
                    SELECT 1 FROM local_files lf
                    JOIN fingerprints f ON f.local_file_id = lf.id
                    WHERE lf.installation_id = ?1 AND lf.relative_path = m.relative_path
                      AND lf.file_kind IN ('package', 'ts4script')
                      AND f.kind = 'sha256' AND f.algorithm_version = 'sha256-v1'
                    GROUP BY lf.id
                    HAVING COUNT(DISTINCT f.value) = 1 AND MIN(f.value) = m.sha256
                )
             FROM ownership_members m WHERE m.manifest_id = ?2 ORDER BY m.path_key",
        )
        .map_err(sql_error)?;
    for manifest in &mut manifests {
        manifest.members = statement
            .query_map(params![installation_id, manifest.id], |row| {
                Ok(ManifestMember {
                    relative_path: row.get(0)?,
                    sha256: row.get(1)?,
                    role: row.get(2)?,
                    index_matches: row.get(3)?,
                })
            })
            .map_err(sql_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(sql_error)?;
    }
    Ok(manifests)
}

pub(crate) fn remove(
    database: &Path,
    installation_id: i64,
    manifest_id: i64,
    revision: i64,
) -> Result<(), String> {
    let _gate = crate::mods_gate::acquire(database)?;
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    let changed = connection
        .execute(
            "DELETE FROM ownership_manifests
             WHERE installation_id = ?1 AND id = ?2 AND revision = ?3",
            params![installation_id, manifest_id, revision],
        )
        .map_err(sql_error)?;
    if changed != 1 {
        return Err("ownership_stale_revision".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn fixture() -> (TempDir, std::path::PathBuf) {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("ownership.sqlite");
        let connection = storage::open(&db).unwrap();
        connection
            .execute_batch(
                "INSERT INTO installations (id, game_root, mods_root, platform, discovered_at, last_seen_at)
                 VALUES (1, 'game', 'mods', 'windows', 'now', 'now'),
                        (2, 'game2', 'mods2', 'windows', 'now', 'now');
                 INSERT INTO local_files (id, installation_id, relative_path, file_kind)
                 VALUES (1, 1, 'Core.package', 'package'),
                        (2, 1, 'Script.ts4script', 'ts4script'),
                        (3, 2, 'Core.package', 'package');",
            )
            .unwrap();
        for id in 1..=3 {
            connection
                .execute(
                    "INSERT INTO fingerprints (local_file_id, kind, value, algorithm_version, computed_at)
                     VALUES (?1, 'sha256', ?2, 'sha256-v1', 'now')",
                    params![id, "a".repeat(64)],
                )
                .unwrap();
        }
        (temp, db)
    }

    fn member(id: i64, path: &str, role: MemberRole) -> MemberInput {
        MemberInput {
            file_id: id,
            relative_path: path.into(),
            sha256: "a".repeat(64),
            role,
        }
    }

    fn request(members: Vec<MemberInput>) -> SaveManifestRequest {
        SaveManifestRequest {
            installation_id: 1,
            manifest_id: None,
            expected_revision: None,
            name: "Example".into(),
            members,
        }
    }

    #[test]
    fn saves_multiple_members_and_keeps_stale_paths_for_review() {
        let (_temp, db) = fixture();
        let id = save(
            &db,
            request(vec![
                member(1, "Core.package", MemberRole::Exclusive),
                member(2, "Script.ts4script", MemberRole::Preserve),
            ]),
        )
        .unwrap();
        let manifests = list(&db, 1).unwrap();
        assert_eq!(manifests[0].id, id);
        assert_eq!(manifests[0].members.len(), 2);
        assert!(manifests[0]
            .members
            .iter()
            .all(|member| member.index_matches));
        let connection = storage::open(&db).unwrap();
        connection
            .execute("DELETE FROM local_files WHERE id = 1", [])
            .unwrap();
        drop(connection);
        let manifests = list(&db, 1).unwrap();
        assert!(!manifests[0].members[0].index_matches);
        assert!(manifests[0].members[1].index_matches);
        assert_eq!(manifests[0].members[1].role, "preserve");
    }

    #[test]
    fn exclusive_conflicts_roll_back_entire_manifest_and_shared_can_coexist() {
        let (_temp, db) = fixture();
        save(
            &db,
            request(vec![member(1, "Core.package", MemberRole::Shared)]),
        )
        .unwrap();
        save(
            &db,
            request(vec![member(1, "Core.package", MemberRole::Shared)]),
        )
        .unwrap();
        let rejected = save(
            &db,
            request(vec![
                member(2, "Script.ts4script", MemberRole::Exclusive),
                member(1, "Core.package", MemberRole::Exclusive),
            ]),
        );
        assert_eq!(rejected.unwrap_err(), "ownership_conflict");
        assert_eq!(list(&db, 1).unwrap().len(), 2);
        assert!(list(&db, 2).unwrap().is_empty());
    }

    #[test]
    fn stale_revision_and_cross_installation_cannot_change_existing_manifest() {
        let (_temp, db) = fixture();
        let id = save(
            &db,
            request(vec![member(1, "Core.package", MemberRole::Exclusive)]),
        )
        .unwrap();
        let mut edit = request(vec![member(2, "Script.ts4script", MemberRole::Exclusive)]);
        edit.manifest_id = Some(id);
        edit.expected_revision = Some(1);
        save(&db, edit).unwrap();
        assert_eq!(
            remove(&db, 1, id, 1).unwrap_err(),
            "ownership_stale_revision"
        );
        assert_eq!(
            remove(&db, 2, id, 2).unwrap_err(),
            "ownership_stale_revision"
        );
        assert_eq!(list(&db, 1).unwrap()[0].revision, 2);
        let invalid = request(vec![member(3, "Core.package", MemberRole::Exclusive)]);
        assert_eq!(save(&db, invalid).unwrap_err(), "ownership_stale_member");
        remove(&db, 1, id, 2).unwrap();
        assert!(list(&db, 1).unwrap().is_empty());
    }

    #[test]
    fn rejects_unsafe_paths_and_normalizes_case_for_collision_detection() {
        for path in [
            "../other.package",
            "/other.package",
            "C:/file.package",
            "a//b.package",
            "a/../b",
            "a./b",
            "a:b",
        ] {
            assert!(path_key(path).is_err());
        }
        assert_eq!(
            path_key("Folder\\Core.package").unwrap(),
            path_key("folder/core.package").unwrap()
        );
    }
}
