use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};

static ACTIVE: OnceLock<Mutex<HashSet<PathBuf>>> = OnceLock::new();

pub(crate) struct Guard(PathBuf);

fn active() -> &'static Mutex<HashSet<PathBuf>> {
    ACTIVE.get_or_init(|| Mutex::new(HashSet::new()))
}

impl Drop for Guard {
    fn drop(&mut self) {
        active()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.0);
    }
}

// One process, one application database: serialize actual scans and
// mutations conservatively. Independent staging workers remain concurrent.
pub(crate) fn acquire(database: &Path) -> Result<Guard, String> {
    let path = std::fs::canonicalize(database).unwrap_or_else(|_| database.to_path_buf());
    let mut keys = active().lock().unwrap_or_else(|e| e.into_inner());
    if !keys.insert(path.clone()) {
        return Err("mods_operation_busy".into());
    }
    Ok(Guard(path))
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
