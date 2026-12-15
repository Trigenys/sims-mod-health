use rusqlite::Connection;
use std::path::Path;

// SQLite owns the OS-level lock. A separate lock database avoids blocking
// the real journal/inventory writes; a process crash releases the lock.
pub(crate) struct Guard {
    _connection: Connection,
}

pub(crate) fn acquire(database: &Path) -> Result<Guard, String> {
    let parent = database.parent().ok_or("mods_lock_invalid_database")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let parent = std::fs::canonicalize(parent).map_err(|e| e.to_string())?;
    let name = database.file_name().ok_or("mods_lock_invalid_database")?;
    let mut lock_name = name.to_os_string();
    lock_name.push(".mods-operation-lock");
    let connection = Connection::open(parent.join(lock_name)).map_err(|e| e.to_string())?;
    connection
        .busy_timeout(std::time::Duration::ZERO)
        .map_err(|e| e.to_string())?;
    connection
        .execute_batch("BEGIN IMMEDIATE;")
        .map_err(|_| "mods_operation_busy".to_string())?;
    Ok(Guard {
        _connection: connection,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exclusive_per_database_and_released_on_drop() {
        let temp = tempfile::TempDir::new().unwrap();
        let db = temp.path().join("one.sqlite");
        let guard = acquire(&db).unwrap();
        assert!(acquire(&db).is_err());
        assert!(acquire(&temp.path().join("two.sqlite")).is_ok());
        drop(guard);
        assert!(acquire(&db).is_ok());
    }
}
