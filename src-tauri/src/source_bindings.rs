use std::path::Path;

use reqwest::Url;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::Deserialize;

use crate::storage;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SourceBindingRequest {
    pub(crate) installation_id: i64,
    pub(crate) file_id: i64,
    pub(crate) sha256: String,
    pub(crate) source_url: Option<String>,
}

fn valid_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn clean_url(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.len() > 2048 || value.chars().any(char::is_control) {
        return Err("invalid_source_url".into());
    }
    let url = Url::parse(value).map_err(|_| "invalid_source_url".to_string())?;
    if url.scheme() != "https"
        || url.domain().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("invalid_source_url".into());
    }
    Ok(url.to_string())
}

pub(crate) fn set(database_path: &Path, request: SourceBindingRequest) -> Result<(), String> {
    let mut connection = storage::open(database_path).map_err(|error| error.to_string())?;
    set_binding(&mut connection, request)
}

fn set_binding(connection: &mut Connection, request: SourceBindingRequest) -> Result<(), String> {
    if !valid_hash(&request.sha256) {
        return Err("source_binding_stale".into());
    }
    let source_url = request.source_url.as_deref().map(clean_url).transpose()?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    // A row ID can be reused after a rescan. Bind only the exact indexed content.
    let current: Option<String> = transaction
        .query_row(
            "SELECT MIN(f.value) FROM local_files lf
             JOIN fingerprints f ON f.local_file_id = lf.id
             WHERE lf.id = ?1 AND lf.installation_id = ?2
               AND lf.file_kind IN ('package', 'ts4script')
               AND f.kind = 'sha256' AND f.algorithm_version = 'sha256-v1'
             GROUP BY lf.id HAVING COUNT(DISTINCT f.value) = 1",
            params![request.file_id, request.installation_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    if current.as_deref() != Some(request.sha256.as_str()) {
        return Err("source_binding_stale".into());
    }

    if let Some(url) = source_url {
        transaction
            .execute(
                "INSERT INTO source_bindings (installation_id, sha256, source_url, updated_at)
                 VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 ON CONFLICT(installation_id, sha256) DO UPDATE SET
                 source_url = excluded.source_url, updated_at = excluded.updated_at",
                params![request.installation_id, request.sha256, url],
            )
            .map_err(|error| error.to_string())?;
    } else {
        transaction
            .execute(
                "DELETE FROM source_bindings WHERE installation_id = ?1 AND sha256 = ?2",
                params![request.installation_id, request.sha256],
            )
            .map_err(|error| error.to_string())?;
    }
    transaction.commit().map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn request(hash: &str, url: Option<&str>) -> SourceBindingRequest {
        SourceBindingRequest {
            installation_id: 1,
            file_id: 1,
            sha256: hash.into(),
            source_url: url.map(str::to_string),
        }
    }

    #[test]
    fn association_survives_reopen_and_rename_but_not_changed_hash() {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("test.sqlite");
        let hash = "a".repeat(64);
        let connection = storage::open(&db).unwrap();
        connection
            .execute_batch(
                "INSERT INTO installations (id, game_root, mods_root, platform, discovered_at, last_seen_at)
                 VALUES (1, 'game', 'mods', 'windows', 'now', 'now');
                 INSERT INTO local_files (id, installation_id, relative_path, file_kind)
                 VALUES (1, 1, 'old.package', 'package');"
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO fingerprints (local_file_id, kind, value, algorithm_version, computed_at)
                 VALUES (1, 'sha256', ?1, 'sha256-v1', 'now')",
                [&hash],
            )
            .unwrap();
        drop(connection);
        set(&db, request(&hash, Some("https://example.com/mod"))).unwrap();

        let connection = storage::open(&db).unwrap();
        connection
            .execute(
                "UPDATE local_files SET relative_path = 'renamed.package' WHERE id = 1",
                [],
            )
            .unwrap();
        drop(connection);
        let snapshot = crate::library::load(&db).unwrap();
        assert_eq!(
            snapshot.items[0].source_url.as_deref(),
            Some("https://example.com/mod")
        );

        let connection = storage::open(&db).unwrap();
        connection
            .execute(
                "UPDATE fingerprints SET value = ?1 WHERE local_file_id = 1",
                ["b".repeat(64)],
            )
            .unwrap();
        drop(connection);
        assert!(crate::library::load(&db).unwrap().items[0]
            .source_url
            .is_none());
        assert_eq!(
            set(&db, request(&hash, None)).unwrap_err(),
            "source_binding_stale"
        );

        let connection = storage::open(&db).unwrap();
        connection
            .execute(
                "UPDATE fingerprints SET value = ?1 WHERE local_file_id = 1",
                [&hash],
            )
            .unwrap();
        drop(connection);
        set(&db, request(&hash, None)).unwrap();
        assert!(crate::library::load(&db).unwrap().items[0]
            .source_url
            .is_none());
    }

    #[test]
    fn rejects_non_https_credentials_and_query_tokens() {
        for url in [
            "http://example.com/mod",
            "file:///C:/Mods/mod",
            "https://user:password@example.com/mod",
            "https://example.com/mod?token=private",
            "https://example.com/mod#secret",
        ] {
            assert!(clean_url(url).is_err());
        }
        assert_eq!(
            clean_url(" https://example.com/mod ").unwrap(),
            "https://example.com/mod"
        );
    }
}
