use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use crate::{game, storage};

pub(crate) const PROGRAM_ROOT: &str = "setup.program_root";
const USER_ROOT: &str = "setup.user_root";
const GUIDE_SEEN: &str = "setup.onboarding_seen";

pub(crate) fn read<T: serde::de::DeserializeOwned>(
    connection: &Connection,
    key: &str,
) -> Result<Option<T>, String> {
    let value = connection
        .query_row(
            "SELECT value_json FROM preferences WHERE key = ?1",
            [key],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    value
        .map(|json| serde_json::from_str(&json).map_err(|error| error.to_string()))
        .transpose()
}

pub(crate) fn write<T: Serialize>(
    connection: &Connection,
    key: &str,
    value: &T,
) -> Result<(), String> {
    let json = serde_json::to_string(value).map_err(|error| error.to_string())?;
    connection
        .execute(
            "INSERT INTO preferences(key, value_json, updated_at)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
             ON CONFLICT(key) DO UPDATE SET
                 value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![key, json],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub(crate) fn selected_program_root(connection: &Connection) -> rusqlite::Result<Option<String>> {
    let has_preferences: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='preferences')",
        [],
        |row| row.get(0),
    )?;
    if !has_preferences {
        return Ok(None);
    }
    connection
        .query_row(
            "SELECT json_extract(value_json, '$') FROM preferences WHERE key = ?1",
            [PROGRAM_ROOT],
            |row| row.get::<_, String>(0),
        )
        .optional()
}

pub(crate) fn saved_program_root(connection: &Connection) -> Result<Option<PathBuf>, String> {
    if let Some(path) = selected_program_root(connection).map_err(|error| error.to_string())? {
        return Ok(Some(PathBuf::from(path)));
    }
    connection
        .query_row(
            "SELECT install_root FROM game_content_installations
             ORDER BY (provider_evidence = 'manual') DESC, last_seen_at DESC, id DESC
             LIMIT 1",
            [],
            |row| row.get::<_, String>(0).map(PathBuf::from),
        )
        .optional()
        .map_err(|error| error.to_string())
}

fn saved_user_root(connection: &Connection) -> Result<Option<PathBuf>, String> {
    if let Some(path) = read::<PathBuf>(connection, USER_ROOT)? {
        return Ok(Some(path));
    }
    game::latest_mod_user_root(connection)
}

pub(crate) fn discover_users(database: &Path) -> Result<Vec<game::InstallationCandidate>, String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    if let Some(root) = saved_user_root(&connection)? {
        // Keep the selected folder authoritative, even if temporarily unavailable.
        return Ok(match game::inspect_manual_path(&root) {
            game::ManualInspection::Available { installation } => vec![installation],
            game::ManualInspection::Unavailable { .. } => Vec::new(),
        });
    }
    Ok(game::discover_installations())
}

pub(crate) fn select_user(database: &Path, path: &Path) -> Result<game::ManualInspection, String> {
    let inspection = game::inspect_manual_path(path);
    if let game::ManualInspection::Available { installation } = &inspection {
        if installation.mods_available {
            let connection = storage::open(database).map_err(|error| error.to_string())?;
            write(&connection, USER_ROOT, &installation.root)?;
        }
    }
    Ok(inspection)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OnboardingState {
    pub(crate) seen: bool,
    pub(crate) configured: bool,
    pub(crate) needs_repair: bool,
}

pub(crate) fn onboarding_state(database: &Path) -> Result<OnboardingState, String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    let program = saved_program_root(&connection)?;
    let user = saved_user_root(&connection)?;
    let game_valid = program.as_deref().is_some_and(game::valid_game_content_path);
    let mods_valid = user.as_ref().is_some_and(|root| root.join("Mods").is_dir());
    let configured = game_valid && mods_valid;
    let needs_repair = (program.is_some() || user.is_some()) && !configured;
    let seen = read::<bool>(&connection, GUIDE_SEEN)?.unwrap_or(configured);
    Ok(OnboardingState {
        seen,
        configured,
        needs_repair,
    })
}

pub(crate) fn mark_seen(database: &Path) -> Result<(), String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    write(&connection, GUIDE_SEEN, &true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    #[test]
    fn restores_legacy_paths_and_seen_state_after_reopen() {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("setup.sqlite3");
        storage::initialize(&db).unwrap();
        let program = temp.path().join("Custom game");
        let user = temp.path().join("Custom user");
        fs::create_dir_all(program.join("Game/Bin")).unwrap();
        fs::create_dir_all(program.join("Data/Client")).unwrap();
        fs::write(program.join("Game/Bin/TS4_x64.exe"), b"fixture").unwrap();
        fs::write(
            program.join("Game/Bin/Default.ini"),
            "[Version]\ngameversion = 1.128.90.1030\n",
        )
        .unwrap();
        fs::create_dir_all(user.join("Mods")).unwrap();
        let selected = game::persist_game_content_path(&db, &program).unwrap();
        assert_eq!(selected.install_root, program);
        {
            let connection = storage::open(&db).unwrap();
            connection
                .execute("DELETE FROM preferences WHERE key = ?1", [PROGRAM_ROOT])
                .unwrap();
            connection
                .execute(
                    "INSERT INTO installations(game_root, mods_root, platform, discovered_at, last_seen_at)
                     VALUES (?1, ?2, 'windows', 'now', 'now')",
                    params![user.to_string_lossy(), user.join("Mods").to_string_lossy()],
                )
                .unwrap();
        }
        let restored = game::refresh_and_persist_game_content(&db).unwrap();
        assert_eq!(restored.installations[0].install_root, program);
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
        assert!(onboarding_state(&db).unwrap().configured);
        assert!(onboarding_state(&db).unwrap().seen);
        mark_seen(&db).unwrap();
        fs::remove_dir_all(&program).unwrap();
        let state = onboarding_state(&db).unwrap();
        assert!(state.seen && state.needs_repair && !state.configured);
        assert!(game::refresh_and_persist_game_content(&db)
            .unwrap()
            .installations
            .is_empty());
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
    }

    #[test]
    fn selected_user_folder_survives_without_a_scan() {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("setup.sqlite3");
        storage::initialize(&db).unwrap();
        let user = temp.path().join("Selected user");
        fs::create_dir_all(user.join("Mods")).unwrap();
        select_user(&db, &user.join("Mods")).unwrap();
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
        mark_seen(&db).unwrap();
        assert!(onboarding_state(&db).unwrap().seen);
    }
}
) FROM preferences WHERE key = ?1",
            [PROGRAM_ROOT],
            |row| row.get::<_, String>(0),
        )
        .optional()
}

pub(crate) fn saved_program_root(connection: &Connection) -> Result<Option<PathBuf>, String> {
    if let Some(path) = read::<PathBuf>(connection, PROGRAM_ROOT)? {
        return Ok(Some(path));
    }
    connection
        .query_row(
            "SELECT install_root FROM game_content_installations
             ORDER BY (provider_evidence = 'manual') DESC, last_seen_at DESC, id DESC
             LIMIT 1",
            [],
            |row| row.get::<_, String>(0).map(PathBuf::from),
        )
        .optional()
        .map_err(|error| error.to_string())
}

fn saved_user_root(connection: &Connection) -> Result<Option<PathBuf>, String> {
    if let Some(path) = read::<PathBuf>(connection, USER_ROOT)? {
        return Ok(Some(path));
    }
    game::latest_mod_user_root(connection)
}

pub(crate) fn discover_users(database: &Path) -> Result<Vec<game::InstallationCandidate>, String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    if let Some(root) = saved_user_root(&connection)? {
        // Keep the selected folder authoritative, even if temporarily unavailable.
        return Ok(match game::inspect_manual_path(&root) {
            game::ManualInspection::Available { installation } => vec![installation],
            game::ManualInspection::Unavailable { .. } => Vec::new(),
        });
    }
    Ok(game::discover_installations())
}

pub(crate) fn select_user(
    database: &Path,
    path: &Path,
) -> Result<game::ManualInspection, String> {
    let inspection = game::inspect_manual_path(path);
    if let game::ManualInspection::Available { installation } = &inspection {
        if installation.mods_available {
            let connection = storage::open(database).map_err(|error| error.to_string())?;
            write(&connection, USER_ROOT, &installation.root)?;
        }
    }
    Ok(inspection)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OnboardingState {
    pub(crate) seen: bool,
    pub(crate) configured: bool,
    pub(crate) needs_repair: bool,
}

pub(crate) fn onboarding_state(database: &Path) -> Result<OnboardingState, String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    let program = saved_program_root(&connection)?;
    let user = saved_user_root(&connection)?;
    let game_valid = program.as_deref().is_some_and(game::valid_game_content_path);
    let mods_valid = user.as_ref().is_some_and(|root| root.join("Mods").is_dir());
    let configured = game_valid && mods_valid;
    let needs_repair = (program.is_some() && !game_valid) || (user.is_some() && !mods_valid);
    let seen = read::<bool>(&connection, GUIDE_SEEN)?.unwrap_or(configured);
    Ok(OnboardingState {
        seen,
        configured,
        needs_repair,
    })
}

pub(crate) fn mark_seen(database: &Path) -> Result<(), String> {
    let connection = storage::open(database).map_err(|error| error.to_string())?;
    write(&connection, GUIDE_SEEN, &true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    #[test]
    fn restores_legacy_paths_and_seen_state_after_reopen() {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("setup.sqlite3");
        storage::initialize(&db).unwrap();
        let program = temp.path().join("Custom game");
        let user = temp.path().join("Custom user");
        fs::create_dir_all(program.join("Game/Bin")).unwrap();
        fs::create_dir_all(program.join("Data/Client")).unwrap();
        fs::write(program.join("Game/Bin/TS4_x64.exe"), b"fixture").unwrap();
        fs::write(
            program.join("Game/Bin/Default.ini"),
            "[Version]\ngameversion = 1.128.90.1030\n",
        )
        .unwrap();
        fs::create_dir_all(user.join("Mods")).unwrap();
        let selected = game::persist_game_content_path(&db, &program).unwrap();
        assert_eq!(selected.install_root, program);
        {
            let connection = storage::open(&db).unwrap();
            connection
                .execute("DELETE FROM preferences WHERE key = ?1", [PROGRAM_ROOT])
                .unwrap();
            connection
                .execute(
                    "INSERT INTO installations(game_root, mods_root, platform, discovered_at, last_seen_at)
                     VALUES (?1, ?2, 'windows', 'now', 'now')",
                    params![user.to_string_lossy(), user.join("Mods").to_string_lossy()],
                )
                .unwrap();
        }
        let restored = game::refresh_and_persist_game_content(&db).unwrap();
        assert_eq!(restored.installations[0].install_root, program);
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
        assert!(onboarding_state(&db).unwrap().configured);
        assert!(onboarding_state(&db).unwrap().seen);
        mark_seen(&db).unwrap();
        fs::remove_dir_all(&program).unwrap();
        let state = onboarding_state(&db).unwrap();
        assert!(state.seen && state.needs_repair && !state.configured);
        assert!(game::refresh_and_persist_game_content(&db)
            .unwrap()
            .installations
            .is_empty());
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
    }

    #[test]
    fn selected_user_folder_survives_without_a_scan() {
        let temp = TempDir::new().unwrap();
        let db = temp.path().join("setup.sqlite3");
        storage::initialize(&db).unwrap();
        let user = temp.path().join("Selected user");
        fs::create_dir_all(user.join("Mods")).unwrap();
        select_user(&db, &user.join("Mods")).unwrap();
        assert_eq!(discover_users(&db).unwrap()[0].root, user);
        mark_seen(&db).unwrap();
        assert!(onboarding_state(&db).unwrap().seen);
    }
}
