use std::{
    error::Error,
    fmt::{Display, Formatter},
    fs,
    path::Path,
};

use rusqlite::Connection;

pub(crate) const LATEST_SCHEMA_VERSION: u32 = 14;

struct Migration {
    version: u32,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        sql: include_str!("../../migrations/0001_initial.sql"),
    },
    Migration {
        version: 2,
        sql: include_str!("../../migrations/0002_incremental_scan_cache.sql"),
    },
    Migration {
        version: 3,
        sql: include_str!("../../migrations/0003_scan_observations.sql"),
    },
    Migration {
        version: 4,
        sql: include_str!("../../migrations/0004_script_fingerprints.sql"),
    },
    Migration {
        version: 5,
        sql: include_str!("../../migrations/0005_overview_scan_summary.sql"),
    },
    Migration {
        version: 6,
        sql: include_str!("../../migrations/0006_update_transactions.sql"),
    },
    Migration {
        version: 7,
        sql: include_str!("../../migrations/0007_game_content_inventory.sql"),
    },
    Migration {
        version: 8,
        sql: include_str!("../../migrations/0008_game_content_manifest_cache.sql"),
    },
    Migration {
        version: 9,
        sql: include_str!("../../migrations/0009_provider_update_sessions.sql"),
    },
    Migration {
        version: 10,
        sql: include_str!("../../migrations/0010_source_bindings.sql"),
    },
    Migration {
        version: 11,
        sql: include_str!("../../migrations/0011_ownership_manifests.sql"),
    },
    Migration {
        version: 12,
        sql: include_str!("../../migrations/0012_mod_install_journal.sql"),
    },
    Migration {
        version: 13,
        sql: include_str!("../../migrations/0013_bulk_prepare_jobs.sql"),
    },
    Migration {
        version: 14,
        sql: include_str!("../../migrations/0014_bulk_target_patch.sql"),
    },
];

#[derive(Debug)]
pub(crate) enum StorageError {
    Io(std::io::Error),
    Sqlite(rusqlite::Error),
    UnsupportedSchemaVersion { found: u32, latest: u32 },
    MigrationVersionMismatch { expected: u32, found: u32 },
}

impl Display for StorageError {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(error) => write!(formatter, "local storage I/O error: {error}"),
            Self::Sqlite(error) => write!(formatter, "local SQLite error: {error}"),
            Self::UnsupportedSchemaVersion { found, latest } => write!(
                formatter,
                "local database schema version {found} is newer than supported version {latest}"
            ),
            Self::MigrationVersionMismatch { expected, found } => write!(
                formatter,
                "migration expected schema version {expected}, but database reported {found}"
            ),
        }
    }
}

impl Error for StorageError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Io(error) => Some(error),
            Self::Sqlite(error) => Some(error),
            Self::UnsupportedSchemaVersion { .. } | Self::MigrationVersionMismatch { .. } => None,
        }
    }
}

impl From<std::io::Error> for StorageError {
    fn from(value: std::io::Error) -> Self {
        Self::Io(value)
    }
}

impl From<rusqlite::Error> for StorageError {
    fn from(value: rusqlite::Error) -> Self {
        Self::Sqlite(value)
    }
}

pub(crate) fn initialize(path: &Path) -> Result<(), StorageError> {
    let _gate = crate::mods_gate::acquire(path)
        .map_err(|error| StorageError::Io(std::io::Error::other(error)))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut connection = Connection::open(path)?;
    configure_connection(&connection)?;
    let current = schema_version(&connection)?;
    if current > 0 && current < LATEST_SCHEMA_VERSION {
        backup_before_upgrade(&connection, path, current)?;
    }
    migrate(&mut connection)?;
    Ok(())
}

fn backup_before_upgrade(
    connection: &Connection,
    path: &Path,
    version: u32,
) -> Result<(), StorageError> {
    let parent = path
        .parent()
        .ok_or_else(|| std::io::Error::other("missing database parent"))?;
    let backup_root = parent.join("database-upgrade-backups");
    fs::create_dir_all(&backup_root)?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(std::io::Error::other)?
        .as_nanos();
    let backup = backup_root.join(format!(
        "schema-{version}-{now}-{}.sqlite3",
        std::process::id()
    ));
    // SQLite builds a consistent snapshot including committed WAL content.
    // VACUUM INTO will refuse a nonempty destination. No migration starts if
    // backup creation, integrity checking, or durability checks fail.
    let name = backup
        .to_str()
        .ok_or_else(|| std::io::Error::other("backup path is not UTF-8"))?;
    connection.execute("VACUUM INTO ?1", [name])?;
    let check = Connection::open_with_flags(&backup, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let integrity: String = check.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
    if integrity != "ok" || schema_version(&check)? != version {
        return Err(std::io::Error::other("pre-upgrade backup integrity check failed").into());
    }
    drop(check);
    fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(&backup)?
        .sync_all()?;
    Ok(())
}

pub(crate) fn open(path: &Path) -> Result<Connection, StorageError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let mut connection = Connection::open(path)?;
    configure_connection(&connection)?;
    migrate(&mut connection)?;

    Ok(connection)
}

fn configure_connection(connection: &Connection) -> Result<(), StorageError> {
    connection.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;
        PRAGMA journal_mode = WAL;
        ",
    )?;

    Ok(())
}

fn schema_version(connection: &Connection) -> Result<u32, StorageError> {
    Ok(connection.query_row("PRAGMA user_version", [], |row| row.get(0))?)
}

fn migrate(connection: &mut Connection) -> Result<(), StorageError> {
    let current = schema_version(connection)?;
    if current > LATEST_SCHEMA_VERSION {
        return Err(StorageError::UnsupportedSchemaVersion {
            found: current,
            latest: LATEST_SCHEMA_VERSION,
        });
    }

    apply_migrations_through(connection, LATEST_SCHEMA_VERSION)
}

fn apply_migrations_through(
    connection: &mut Connection,
    target_version: u32,
) -> Result<(), StorageError> {
    let mut current = schema_version(connection)?;

    for migration in MIGRATIONS {
        if migration.version <= current || migration.version > target_version {
            continue;
        }

        let transaction = connection.transaction()?;
        transaction.execute_batch(migration.sql)?;

        let reported = schema_version(&transaction)?;
        if reported != migration.version {
            return Err(StorageError::MigrationVersionMismatch {
                expected: migration.version,
                found: reported,
            });
        }

        transaction.commit()?;
        current = migration.version;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    fn in_memory_database() -> Connection {
        let connection = Connection::open_in_memory().expect("open in-memory database");
        configure_connection(&connection).expect("configure database");
        connection
    }

    fn table_names(connection: &Connection) -> BTreeSet<String> {
        let mut statement = connection
            .prepare(
                "SELECT name
                 FROM sqlite_master
                 WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
                 ORDER BY name",
            )
            .expect("prepare table-name query");

        statement
            .query_map([], |row| row.get::<_, String>(0))
            .expect("query table names")
            .collect::<Result<BTreeSet<_>, _>>()
            .expect("collect table names")
    }

    fn column_names(connection: &Connection, table: &str) -> BTreeSet<String> {
        let mut statement = connection
            .prepare(&format!("PRAGMA table_info({table})"))
            .expect("prepare table-info query");

        statement
            .query_map([], |row| row.get::<_, String>(1))
            .expect("query columns")
            .collect::<Result<BTreeSet<_>, _>>()
            .expect("collect columns")
    }

    #[test]
    fn fresh_database_reaches_latest_schema() {
        let mut connection = in_memory_database();

        migrate(&mut connection).expect("migrate fresh database");

        assert_eq!(
            schema_version(&connection).expect("schema version"),
            LATEST_SCHEMA_VERSION
        );

        let expected = BTreeSet::from([
            "bulk_prepare_jobs".to_string(),
            "conflict_observations".to_string(),
            "diagnostics".to_string(),
            "fingerprints".to_string(),
            "game_content_installations".to_string(),
            "game_content_manifest_cache".to_string(),
            "installations".to_string(),
            "installed_packs".to_string(),
            "local_artifacts".to_string(),
            "local_files".to_string(),
            "mod_install_journal".to_string(),
            "mod_install_steps".to_string(),
            "preferences".to_string(),
            "ownership_manifests".to_string(),
            "ownership_members".to_string(),
            "provider_update_events".to_string(),
            "provider_update_sessions".to_string(),
            "restore_points".to_string(),
            "scan_observations".to_string(),
            "scan_sessions".to_string(),
            "source_bindings".to_string(),
            "update_events".to_string(),
            "update_transactions".to_string(),
        ]);

        assert_eq!(table_names(&connection), expected);
    }

    #[test]
    fn version_one_upgrades_forward_without_losing_local_files() {
        let mut connection = in_memory_database();
        apply_migrations_through(&mut connection, 1).expect("apply v1");

        connection
            .execute(
                "INSERT INTO installations
                    (game_root, mods_root, platform, game_version, discovered_at, last_seen_at)
                 VALUES (?1, ?2, 'windows', ?3, ?4, ?4)",
                (
                    r"C:\Games\The Sims 4",
                    r"C:\Users\Player\Documents\Electronic Arts\The Sims 4\Mods",
                    "1.128.90",
                    "2026-09-25T12:00:00Z",
                ),
            )
            .expect("insert installation");

        connection
            .execute(
                "INSERT INTO scan_sessions
                    (installation_id, started_at, status, mode)
                 VALUES (1, ?1, 'completed', 'full')",
                ["2026-09-25T12:01:00Z"],
            )
            .expect("insert scan");

        connection
            .execute(
                "INSERT INTO local_files
                    (installation_id, relative_path, file_kind, first_seen_scan_id, last_seen_scan_id)
                 VALUES (1, ?1, 'package', 1, 1)",
                ["Gameplay/example.package"],
            )
            .expect("insert local file");

        migrate(&mut connection).expect("upgrade database");

        assert_eq!(
            schema_version(&connection).expect("schema version"),
            LATEST_SCHEMA_VERSION
        );

        let columns = column_names(&connection, "local_files");
        for required in [
            "size_bytes",
            "modified_ns",
            "quick_fingerprint",
            "hashed_at",
        ] {
            assert!(
                columns.contains(required),
                "missing cache column {required}"
            );
        }

        let relative_path: String = connection
            .query_row(
                "SELECT relative_path FROM local_files WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .expect("local file survives migration");

        assert_eq!(relative_path, "Gameplay/example.package");

        let scan_columns = column_names(&connection, "scan_sessions");
        assert!(scan_columns.contains("files_skipped"));
        assert!(scan_columns.contains("observation_count"));

        let update_columns = column_names(&connection, "update_transactions");
        for required in [
            "restore_point_id",
            "target_relative_path",
            "source_kind",
            "source_url",
            "current_release_id",
            "replacement_release_id",
            "expected_sha256",
            "observed_sha256",
            "original_sha256",
            "status",
        ] {
            assert!(
                update_columns.contains(required),
                "missing update transaction column {required}"
            );
        }
    }

    #[test]
    fn version_three_upgrades_fingerprint_schema_without_losing_rows() {
        let mut connection = in_memory_database();
        apply_migrations_through(&mut connection, 3).expect("apply v3");

        connection
            .execute(
                "INSERT INTO installations (
                    game_root, mods_root, platform, discovered_at, last_seen_at
                 )
                 VALUES ('game', 'mods', 'windows', 'now', 'now')",
                [],
            )
            .expect("insert installation");
        connection
            .execute(
                "INSERT INTO local_files (
                    installation_id, relative_path, file_kind
                 )
                 VALUES (1, 'mod.package', 'package')",
                [],
            )
            .expect("insert local file");
        connection
            .execute(
                "INSERT INTO fingerprints (
                    local_file_id, kind, value, algorithm_version, computed_at
                 )
                 VALUES (1, 'sha256', 'abc', 'sha256-v1', 'now')",
                [],
            )
            .expect("insert v3 fingerprint");

        migrate(&mut connection).expect("upgrade to v4");

        let preserved: String = connection
            .query_row(
                "SELECT value FROM fingerprints
                 WHERE local_file_id = 1 AND kind = 'sha256'",
                [],
                |row| row.get(0),
            )
            .expect("preserved SHA fingerprint");
        assert_eq!(preserved, "abc");

        connection
            .execute(
                "INSERT INTO fingerprints (
                    local_file_id, kind, value, algorithm_version, computed_at
                 )
                 VALUES (1, 'script_signature', 'script-id', 'v1', 'now')",
                [],
            )
            .expect("v4 accepts script signature");
    }

    #[test]
    fn incremental_cache_key_is_indexed() {
        let mut connection = in_memory_database();
        migrate(&mut connection).expect("migrate database");

        let index_sql: String = connection
            .query_row(
                "SELECT sql FROM sqlite_master
                 WHERE type = 'index' AND name = 'idx_local_files_incremental_cache'",
                [],
                |row| row.get(0),
            )
            .expect("incremental cache index");

        assert!(index_sql.contains("installation_id"));
        assert!(index_sql.contains("relative_path"));
        assert!(index_sql.contains("size_bytes"));
        assert!(index_sql.contains("modified_ns"));
    }

    #[test]
    fn foreign_keys_are_enabled() {
        let connection = in_memory_database();

        let enabled: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("foreign-key pragma");

        assert_eq!(enabled, 1);
    }

    #[test]
    fn future_database_version_is_rejected_instead_of_downgraded() {
        let mut connection = in_memory_database();
        connection
            .execute_batch("PRAGMA user_version = 99;")
            .expect("set future schema version");

        let error = migrate(&mut connection).expect_err("future schema must be rejected");

        assert!(matches!(
            error,
            StorageError::UnsupportedSchemaVersion {
                found: 99,
                latest: LATEST_SCHEMA_VERSION
            }
        ));
    }

    #[test]
    fn beta_six_upgrade_preserves_populated_database_and_verified_backup() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("sims-mod-health.sqlite3");
        let mut connection = Connection::open(&db).unwrap();
        configure_connection(&connection).unwrap();
        apply_migrations_through(&mut connection, 9).unwrap();
        connection.execute_batch(
            "INSERT INTO installations(id,game_root,mods_root,platform,game_version,discovered_at,last_seen_at)
                VALUES(1,'game','mods','windows','1.119.0.0','now','now');
             INSERT INTO local_files(id,installation_id,relative_path,file_kind)
                VALUES(1,1,'example.package','package');
             INSERT INTO fingerprints(local_file_id,kind,value,algorithm_version,computed_at)
                VALUES(1,'sha256','old-hash','sha256-v1','now');
             INSERT INTO preferences(key,value_json,updated_at)
                VALUES('migration-fixture','true','now');"
        ).unwrap();
        drop(connection);
        initialize(&db).unwrap();
        let current = open(&db).unwrap();
        assert_eq!(schema_version(&current).unwrap(), LATEST_SCHEMA_VERSION);
        assert_eq!(
            current
                .query_row("SELECT value FROM fingerprints", [], |row| row
                    .get::<_, String>(0))
                .unwrap(),
            "old-hash"
        );
        let backups = fs::read_dir(temp.path().join("database-upgrade-backups"))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(backups.len(), 1);
        let original = Connection::open(backups[0].path()).unwrap();
        assert_eq!(schema_version(&original).unwrap(), 9);
        assert_eq!(
            original
                .query_row(
                    "SELECT value_json FROM preferences WHERE key='migration-fixture'",
                    [],
                    |row| row.get::<_, String>(0)
                )
                .unwrap(),
            "true"
        );
        initialize(&db).unwrap();
        assert_eq!(
            fs::read_dir(temp.path().join("database-upgrade-backups"))
                .unwrap()
                .count(),
            1
        );
    }
}
