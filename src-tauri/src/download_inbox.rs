use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use crate::{fingerprint, mutation};

const MAX_BYTES: u64 = 256 * 1024 * 1024;
const MAX_ENTRIES: usize = 10_000;
static NEXT_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DownloadCandidate {
    pub(crate) filename: String,
    pub(crate) size_bytes: u64,
    pub(crate) modified_ms: u64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InboxEntry {
    pub(crate) id: String,
    pub(crate) filename: String,
    pub(crate) size_bytes: u64,
    pub(crate) sha256: String,
    source_kind: String,
    integrity: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InboxSnapshot {
    downloads_root: Option<String>,
    candidates: Vec<DownloadCandidate>,
    staged: Vec<InboxEntry>,
    truncated: bool,
}

fn io_error(error: std::io::Error) -> String {
    format!("inbox_io: {error}")
}

pub(crate) fn valid_name(name: &str) -> bool {
    if name.is_empty()
        || name.len() > 240
        || name.ends_with(['.', ' '])
        || name
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
    {
        return false;
    }
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    if stem.is_empty()
        || matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4
    {
        return false;
    }
    matches!(
        Path::new(name)
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("zip" | "package" | "ts4script" | "rar" | "7z")
    )
}

pub(crate) fn safe_metadata(path: &Path) -> Result<fs::Metadata, String> {
    let metadata = fs::symlink_metadata(path).map_err(io_error)?;
    if metadata.file_type().is_symlink() {
        return Err("inbox_link_rejected".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x400 != 0 {
            return Err("inbox_link_rejected".into());
        }
    }
    Ok(metadata)
}

fn modified_ms(metadata: &fs::Metadata) -> Result<u64, String> {
    let value = metadata
        .modified()
        .map_err(io_error)?
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "inbox_invalid_timestamp".to_string())?
        .as_millis();
    u64::try_from(value).map_err(|_| "inbox_invalid_timestamp".into())
}

fn directory(path: &Path) -> Result<PathBuf, String> {
    if !safe_metadata(path)?.is_dir() {
        return Err("inbox_not_directory".into());
    }
    fs::canonicalize(path).map_err(io_error)
}

fn inbox_root(app_data: &Path) -> Result<PathBuf, String> {
    let parent = directory(app_data)?;
    let root = parent.join("download-inbox");
    match fs::create_dir(&root) {
        Ok(()) => (),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => (),
        Err(error) => return Err(io_error(error)),
    }
    let actual = directory(&root)?;
    if actual.parent() != Some(parent.as_path()) {
        return Err("inbox_path_rejected".into());
    }
    Ok(actual)
}

fn scan_candidates(root: &Path) -> Result<(Vec<DownloadCandidate>, bool), String> {
    let root = directory(root)?;
    let mut candidates = Vec::new();
    let mut truncated = false;
    for (index, entry) in fs::read_dir(root).map_err(io_error)?.enumerate() {
        if index >= MAX_ENTRIES {
            truncated = true;
            break;
        }
        let entry = entry.map_err(io_error)?;
        let Some(filename) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if !valid_name(&filename) {
            continue;
        }
        let Ok(metadata) = safe_metadata(&entry.path()) else {
            continue;
        };
        if metadata.is_file() && metadata.len() > 0 && metadata.len() <= MAX_BYTES {
            candidates.push(DownloadCandidate {
                filename,
                size_bytes: metadata.len(),
                modified_ms: modified_ms(&metadata)?,
            });
        }
    }
    candidates.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then(a.filename.cmp(&b.filename))
    });
    Ok((candidates, truncated))
}

pub(crate) fn allocate(root: &Path) -> Result<(String, PathBuf), String> {
    for _ in 0..16 {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| "inbox_invalid_timestamp".to_string())?
            .as_nanos();
        let id = format!(
            "{now}-{}-{}",
            std::process::id(),
            NEXT_ID.fetch_add(1, Ordering::Relaxed)
        );
        let path = root.join(&id);
        match fs::create_dir(&path) {
            Ok(()) => return Ok((id, path)),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(io_error(error)),
        }
    }
    Err("inbox_allocation_failed".into())
}

fn observed(path: &Path) -> Result<String, String> {
    fingerprint::sha256_file(path, || false)
        .map_err(io_error)?
        .ok_or_else(|| "inbox_hash_cancelled".into())
}

pub(crate) fn checked_child(parent: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.len() > 100 || !id.bytes().all(|b| b.is_ascii_digit() || b == b'-') {
        return Err("inbox_invalid_id".into());
    }
    let parent = directory(parent)?;
    let child = directory(&parent.join(id))?;
    if child.parent() != Some(parent.as_path()) {
        return Err("inbox_path_rejected".into());
    }
    Ok(child)
}

pub(crate) fn verified_entry(
    app_data: &Path,
    id: &str,
) -> Result<(InboxEntry, PathBuf, PathBuf), String> {
    let job = checked_child(&inbox_root(app_data)?, id)?;
    let marker = job.join("entry.json");
    let metadata = safe_metadata(&marker)?;
    if !metadata.is_file() || metadata.len() > 8192 {
        return Err("inbox_invalid_entry".into());
    }
    let entry: InboxEntry = serde_json::from_reader(File::open(marker).map_err(io_error)?)
        .map_err(|_| "inbox_invalid_entry".to_string())?;
    let payload = job.join("payload");
    let metadata = safe_metadata(&payload)?;
    if entry.id != id
        || !valid_name(&entry.filename)
        || !metadata.is_file()
        || metadata.len() != entry.size_bytes
        || metadata.len() == 0
        || metadata.len() > MAX_BYTES
        || observed(&payload)? != entry.sha256
    {
        return Err("inbox_payload_changed".into());
    }
    Ok((entry, job, payload))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportRequest {
    filename: String,
    size_bytes: u64,
    modified_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportOutcome {
    filename: String,
    entry: Option<InboxEntry>,
    error: Option<String>,
}

pub(crate) fn import_batch(
    app_data: &Path,
    requests: Vec<ImportRequest>,
) -> Result<Vec<ImportOutcome>, String> {
    if requests.len() > 500 {
        return Err("inbox_batch_limit".into());
    }
    Ok(crate::work_pool::map(&requests, |request| {
        let result = import(
            app_data,
            request.filename.clone(),
            request.size_bytes,
            request.modified_ms,
        );
        let (entry, error) = match result {
            Ok(entry) => (Some(entry), None),
            Err(error) => (None, Some(error)),
        };
        ImportOutcome {
            filename: request.filename.clone(),
            entry,
            error,
        }
    }))
}

fn publish(
    job: &Path,
    id: String,
    filename: String,
    source_kind: &str,
    expected: Option<&str>,
) -> Result<InboxEntry, String> {
    let partial = job.join("payload.partial");
    let metadata = safe_metadata(&partial)?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_BYTES {
        return Err("inbox_invalid_size".into());
    }
    let sha256 = observed(&partial)?;
    if expected.is_some_and(|hash| !hash.eq_ignore_ascii_case(&sha256)) {
        return Err("inbox_integrity_mismatch".into());
    }
    let entry = InboxEntry {
        id,
        filename,
        size_bytes: metadata.len(),
        sha256,
        source_kind: source_kind.into(),
        integrity: if expected.is_some() {
            "expected_hash_matched"
        } else {
            "observed_only"
        }
        .into(),
    };
    fs::rename(&partial, job.join("payload")).map_err(io_error)?;
    let bytes = serde_json::to_vec(&entry).map_err(|_| "inbox_metadata_failed".to_string())?;
    let mut marker = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(job.join("entry.partial"))
        .map_err(io_error)?;
    marker.write_all(&bytes).map_err(io_error)?;
    marker.sync_all().map_err(io_error)?;
    drop(marker);
    fs::rename(job.join("entry.partial"), job.join("entry.json")).map_err(io_error)?;
    Ok(entry)
}

fn import_from(
    downloads: &Path,
    root: &Path,
    filename: String,
    size_bytes: u64,
    timestamp: u64,
) -> Result<InboxEntry, String> {
    if !valid_name(&filename) {
        return Err("inbox_invalid_filename".into());
    }
    let downloads = directory(downloads)?;
    let source = downloads.join(&filename);
    let before = safe_metadata(&source)?;
    if !before.is_file()
        || before.len() != size_bytes
        || modified_ms(&before)? != timestamp
        || size_bytes == 0
        || size_bytes > MAX_BYTES
        || fs::canonicalize(&source).map_err(io_error)?.parent() != Some(downloads.as_path())
    {
        return Err("inbox_source_changed".into());
    }
    let (id, job) = allocate(root)?;
    let result = (|| {
        let input = File::open(&source).map_err(io_error)?;
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(job.join("payload.partial"))
            .map_err(io_error)?;
        let written =
            std::io::copy(&mut input.take(MAX_BYTES + 1), &mut output).map_err(io_error)?;
        output.sync_all().map_err(io_error)?;
        drop(output);
        let after = safe_metadata(&source)?;
        if written != size_bytes
            || after.len() != size_bytes
            || modified_ms(&after)? != timestamp
            || observed(&source)? != observed(&job.join("payload.partial"))?
        {
            return Err("inbox_source_changed".into());
        }
        publish(&job, id, filename, "manual", None)
    })();
    // Incomplete jobs are not published or installable. Leave them isolated
    // for explicit cleanup/recovery rather than recursively deleting paths.
    result
}

pub(crate) fn import(
    app_data: &Path,
    filename: String,
    size_bytes: u64,
    modified_ms: u64,
) -> Result<InboxEntry, String> {
    let downloads = dirs::download_dir().ok_or("inbox_downloads_unavailable")?;
    import_from(
        &downloads,
        &inbox_root(app_data)?,
        filename,
        size_bytes,
        modified_ms,
    )
}

pub(crate) async fn download(
    app_data: &Path,
    filename: String,
    url: String,
    expected_sha256: Option<String>,
) -> Result<InboxEntry, String> {
    // CurseForge authentication and distribution permissions are not yet
    // qualified. Use assisted intake for those creators rather than bypassing.
    if !valid_name(&filename) {
        return Err("inbox_invalid_filename".into());
    }
    if expected_sha256
        .as_ref()
        .is_some_and(|hash| hash.len() != 64 || !hash.bytes().all(|byte| byte.is_ascii_hexdigit()))
    {
        return Err("inbox_invalid_hash".into());
    }
    let root = inbox_root(app_data)?;
    let (id, job) = allocate(&root)?;
    mutation::download_to_file("github_releases", &url, &job.join("payload.partial"))
        .await
        .map_err(|_| "inbox_download_failed".to_string())?;
    publish(
        &job,
        id,
        filename,
        "github_releases",
        expected_sha256.as_deref(),
    )
}

pub(crate) fn list(app_data: &Path) -> Result<InboxSnapshot, String> {
    let downloads = dirs::download_dir();
    let (candidates, mut truncated) = match downloads.as_ref() {
        Some(path) => scan_candidates(path)?,
        None => (Vec::new(), false),
    };
    let root = inbox_root(app_data)?;
    let mut staged = Vec::new();
    for (index, entry) in fs::read_dir(&root).map_err(io_error)?.enumerate() {
        if index >= MAX_ENTRIES {
            truncated = true;
            break;
        }
        let entry = entry.map_err(io_error)?;
        let job = entry.path();
        if !safe_metadata(&job).is_ok_and(|metadata| metadata.is_dir()) {
            continue;
        }
        let marker = job.join("entry.json");
        if !safe_metadata(&marker)
            .is_ok_and(|metadata| metadata.is_file() && metadata.len() <= 8192)
        {
            continue;
        }
        let bytes = fs::read(marker).map_err(io_error)?;
        let Ok(record) = serde_json::from_slice::<InboxEntry>(&bytes) else {
            continue;
        };
        if entry.file_name().to_str() != Some(record.id.as_str())
            || !valid_name(&record.filename)
            || !safe_metadata(&job.join("payload"))
                .is_ok_and(|m| m.is_file() && m.len() == record.size_bytes)
        {
            continue;
        }
        staged.push(record);
    }
    staged.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(InboxSnapshot {
        downloads_root: downloads.map(|path| path.to_string_lossy().into_owned()),
        candidates,
        staged,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn imports_copy_and_preserves_original() {
        let temp = TempDir::new().unwrap();
        let downloads = temp.path().join("Downloads");
        let root = temp.path().join("inbox");
        fs::create_dir(&downloads).unwrap();
        fs::create_dir(&root).unwrap();
        let source = downloads.join("Example.zip");
        fs::write(&source, b"example bytes").unwrap();
        fs::write(downloads.join("partial.zip.crdownload"), b"partial").unwrap();
        let (candidates, truncated) = scan_candidates(&downloads).unwrap();
        assert!(!truncated);
        assert_eq!(candidates.len(), 1);
        let candidate = &candidates[0];
        let entry = import_from(
            &downloads,
            &root,
            candidate.filename.clone(),
            candidate.size_bytes,
            candidate.modified_ms,
        )
        .unwrap();
        assert_eq!(
            fs::read(root.join(&entry.id).join("payload")).unwrap(),
            b"example bytes"
        );
        assert!(root.join(&entry.id).join("entry.json").is_file());
        assert_eq!(fs::read(source).unwrap(), b"example bytes");
        assert_eq!(entry.integrity, "observed_only");
    }

    #[test]
    fn rejects_changed_source_and_unsafe_names() {
        let temp = TempDir::new().unwrap();
        let source = temp.path().join("Example.package");
        fs::write(&source, b"abc").unwrap();
        let metadata = fs::metadata(&source).unwrap();
        assert!(import_from(
            temp.path(),
            temp.path(),
            "Example.package".into(),
            4,
            modified_ms(&metadata).unwrap()
        )
        .is_err());
        for name in [
            "../bad.zip",
            "C:\\bad.zip",
            "x.zip.part",
            "NUL.zip",
            "folder/mod.zip",
            "file.exe",
        ] {
            assert!(!valid_name(name));
        }
    }

    #[test]
    fn mismatch_never_publishes_entry() {
        let temp = TempDir::new().unwrap();
        fs::write(temp.path().join("payload.partial"), b"bad bytes").unwrap();
        assert!(publish(
            temp.path(),
            "1".into(),
            "mod.zip".into(),
            "manual",
            Some(&"0".repeat(64))
        )
        .is_err());
        assert!(!temp.path().join("entry.json").exists());
    }
}
