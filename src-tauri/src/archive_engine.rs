use std::{
    collections::BTreeSet,
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use zip::ZipArchive;

use crate::{dbpf, download_inbox, fingerprint, ts4script};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ArchiveMember {
    pub(crate) relative_path: String,
    pub(crate) sha256: String,
    pub(crate) size_bytes: u64,
    pub(crate) staged_name: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Inspection {
    pub(crate) inbox_id: String,
    pub(crate) inspection_id: String,
    pub(crate) archive_sha256: String,
    pub(crate) members: Vec<ArchiveMember>,
    pub(crate) ignored: Vec<String>,
}

fn error(e: impl std::fmt::Display) -> String {
    format!("archive_io: {e}")
}

// Conservative Windows-safe relative paths, including device names,
// separators, case-fold collision keys and trailing dots/spaces.
pub(crate) fn normalized_path(path: &str) -> Result<String, String> {
    let normalized = path.replace('\\', "/");
    if normalized.len() > 1024 || normalized.split('/').count() > 32 {
        return Err("archive_unsafe_path".into());
    }
    for part in normalized.split('/') {
        let stem = part
            .split('.')
            .next()
            .unwrap_or("")
            .trim_end()
            .to_uppercase();
        if part.is_empty()
            || part == "."
            || part == ".."
            || part.ends_with(['.', ' '])
            || part
                .chars()
                .any(|c| c.is_control() || "<>:\"|?*".contains(c))
            || matches!(
                stem.as_str(),
                "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
            )
            || ((stem.starts_with("COM") || stem.starts_with("LPT")) && stem.chars().count() == 4)
        {
            return Err("archive_unsafe_path".into());
        }
    }
    Ok(normalized)
}

fn kind(path: &str) -> Option<&'static str> {
    match Path::new(path)
        .extension()?
        .to_str()?
        .to_ascii_lowercase()
        .as_str()
    {
        "package" => Some("package"),
        "ts4script" => Some("ts4script"),
        _ => None,
    }
}

fn hash(path: &Path) -> Result<String, String> {
    fingerprint::sha256_file(path, || false)
        .map_err(error)?
        .ok_or_else(|| "archive_hash_cancelled".into())
}

fn stage_member(
    mut source: impl Read,
    root: &Path,
    name: String,
    bytes: u64,
    index: usize,
) -> Result<ArchiveMember, String> {
    let file_kind = kind(&name).ok_or("archive_unsupported_member")?;
    if bytes == 0 || bytes > ts4script::MAX_ENTRY_EXPANDED_BYTES {
        return Err("archive_member_size".into());
    }
    let staged_name = format!("{index}.{file_kind}");
    let target = root.join(&staged_name);
    let mut output = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(error)?;
    let count = std::io::copy(&mut source.by_ref().take(bytes + 1), &mut output).map_err(error)?;
    if count != bytes {
        return Err("archive_member_size_mismatch".into());
    }
    output.sync_all().map_err(error)?;
    drop(output);
    if file_kind == "package" {
        dbpf::parse_path(&target).map_err(|_| "archive_invalid_package".to_string())?;
    } else {
        ts4script::inspect_path(&target).map_err(|_| "archive_invalid_script".to_string())?;
    }
    Ok(ArchiveMember {
        relative_path: name,
        sha256: hash(&target)?,
        size_bytes: bytes,
        staged_name,
    })
}

pub(crate) fn inspect(app_data: &Path, inbox_id: &str) -> Result<Inspection, String> {
    let (entry, job, payload) = download_inbox::verified_entry(app_data, inbox_id)?;
    let (inspection_id, root) = download_inbox::allocate(&job)?;
    let mut members = Vec::new();
    let mut ignored = Vec::new();
    let mut seen = BTreeSet::new();
    let mut file = File::open(&payload).map_err(error)?;
    if entry.filename.to_ascii_lowercase().ends_with(".zip") {
        // Reuse existing ZIP preflight (EOCD, declared limits, encryption,
        // traversal, symlinks), then stream only supported mod members.
        ts4script::inspect_reader(&mut file).map_err(|_| "archive_preflight_failed".to_string())?;
        file.seek(SeekFrom::Start(0)).map_err(error)?;
        let mut zip = ZipArchive::new(file).map_err(error)?;
        if zip.len() > ts4script::MAX_ARCHIVE_ENTRIES {
            return Err("archive_entry_limit".into());
        }
        let mut expanded = 0u64;
        for index in 0..zip.len() {
            let mut item = zip.by_index(index).map_err(error)?;
            let raw = item.name().map_err(error)?.into_owned();
            let name = normalized_path(raw.trim_end_matches('/'))?;
            if !seen.insert(name.to_lowercase()) || item.is_symlink() || item.encrypted() {
                return Err("archive_duplicate_or_unsafe_entry".into());
            }
            if item.is_dir() {
                continue;
            }
            let bytes = item.size();
            expanded = expanded
                .checked_add(bytes)
                .ok_or("archive_expanded_limit")?;
            if expanded > ts4script::MAX_TOTAL_EXPANDED_BYTES
                || bytes > ts4script::MAX_ENTRY_EXPANDED_BYTES
                || bytes
                    > item
                        .compressed_size()
                        .saturating_mul(ts4script::MAX_COMPRESSION_RATIO)
            {
                return Err("archive_expanded_limit".into());
            }
            if kind(&name).is_none() {
                ignored.push(name);
                continue;
            }
            members.push(stage_member(&mut item, &root, name, bytes, index)?);
        }
    } else if kind(&entry.filename).is_some() {
        members.push(stage_member(
            file,
            &root,
            normalized_path(&entry.filename)?,
            entry.size_bytes,
            0,
        )?);
    } else {
        return Err("archive_format_not_supported".into());
    }
    if members.is_empty() || hash(&payload)? != entry.sha256 {
        return Err("archive_empty_or_changed".into());
    }
    let inspection = Inspection {
        inbox_id: inbox_id.into(),
        inspection_id,
        archive_sha256: entry.sha256,
        members,
        ignored,
    };
    let mut marker = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(root.join("inspection.partial"))
        .map_err(error)?;
    serde_json::to_writer(&mut marker, &inspection).map_err(error)?;
    marker.flush().map_err(error)?;
    marker.sync_all().map_err(error)?;
    drop(marker);
    fs::rename(
        root.join("inspection.partial"),
        root.join("inspection.json"),
    )
    .map_err(error)?;
    Ok(inspection)
}

pub(crate) fn load(
    app_data: &Path,
    inbox_id: &str,
    inspection_id: &str,
) -> Result<Inspection, String> {
    let (entry, job, _) = download_inbox::verified_entry(app_data, inbox_id)?;
    let root = download_inbox::checked_child(&job, inspection_id)?;
    let marker = root.join("inspection.json");
    let metadata = download_inbox::safe_metadata(&marker)?;
    if !metadata.is_file() || metadata.len() > 8 * 1024 * 1024 {
        return Err("archive_invalid_manifest".into());
    }
    let result: Inspection =
        serde_json::from_reader(File::open(marker).map_err(error)?).map_err(error)?;
    if result.inbox_id != inbox_id
        || result.inspection_id != inspection_id
        || result.archive_sha256 != entry.sha256
        || result.members.is_empty()
        || result.members.len() > ts4script::MAX_ARCHIVE_ENTRIES
    {
        return Err("archive_invalid_manifest".into());
    }
    let mut names = BTreeSet::new();
    let mut staged_names = BTreeSet::new();
    let mut total = 0u64;
    for member in &result.members {
        let name = normalized_path(&member.relative_path)?;
        let staged = normalized_path(&member.staged_name)?;
        total = total
            .checked_add(member.size_bytes)
            .ok_or("archive_expanded_limit")?;
        if member.size_bytes == 0
            || member.size_bytes > ts4script::MAX_ENTRY_EXPANDED_BYTES
            || total > ts4script::MAX_TOTAL_EXPANDED_BYTES
            || staged.contains('/')
            || !staged_names.insert(staged.to_lowercase())
            || !names.insert(name.to_lowercase())
            || kind(&name) != kind(&staged)
            || kind(&name).is_none()
        {
            return Err("archive_invalid_manifest".into());
        }
        let target: PathBuf = root.join(staged);
        let metadata = download_inbox::safe_metadata(&target)?;
        if !metadata.is_file()
            || metadata.len() != member.size_bytes
            || hash(&target)? != member.sha256
        {
            return Err("archive_staged_member_changed".into());
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn windows_path_rules_reject_aliases_and_traversal() {
        for name in [
            "../bad.package",
            "/a.package",
            "C:/a.package",
            "a//b.package",
            "AUX.package",
            "dir./a.package",
            "dir /a.package",
            "LPT1.package",
            "a:stream.package",
        ] {
            assert!(normalized_path(name).is_err());
        }
        assert_eq!(
            normalized_path("Folder\\mod.package").unwrap(),
            "Folder/mod.package"
        );
    }

    #[test]
    fn fake_package_never_passes_structural_validation() {
        let root = tempfile::TempDir::new().unwrap();
        assert!(stage_member(
            &b"<html>not a mod"[..],
            root.path(),
            "a.package".into(),
            15,
            0
        )
        .is_err());
    }

    fn zip_bytes(entries: &[(&str, &[u8])]) -> Vec<u8> {
        use std::io::Cursor;
        use zip::{
            write::{SimpleFileOptions, ZipWriter},
            CompressionMethod,
        };
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        for (name, bytes) in entries {
            writer.start_file(*name, options).unwrap();
            writer.write_all(bytes).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    fn inbox_fixture(root: &Path, bytes: &[u8]) {
        let job = root.join("download-inbox").join("123-1-0");
        fs::create_dir_all(&job).unwrap();
        let payload = job.join("payload");
        fs::write(&payload, bytes).unwrap();
        let marker = serde_json::json!({
            "id": "123-1-0", "filename": "mod.zip", "sizeBytes": bytes.len(),
            "sha256": hash(&payload).unwrap(), "sourceKind": "manual", "integrity": "observed_only"
        });
        fs::write(job.join("entry.json"), serde_json::to_vec(&marker).unwrap()).unwrap();
    }

    #[test]
    fn zip_stages_script_as_one_file_and_retains_ignored_entries() {
        let root = tempfile::TempDir::new().unwrap();
        let script = zip_bytes(&[("module.pyc", b"fixture")]);
        let outer = zip_bytes(&[
            ("Folder/core.ts4script", &script),
            ("README.txt", b"read me"),
        ]);
        inbox_fixture(root.path(), &outer);
        let inspection = inspect(root.path(), "123-1-0").unwrap();
        assert_eq!(inspection.members.len(), 1);
        assert_eq!(inspection.members[0].relative_path, "Folder/core.ts4script");
        assert_eq!(inspection.ignored, vec!["README.txt"]);
        assert!(load(root.path(), "123-1-0", &inspection.inspection_id).is_ok());
        let staged = root
            .path()
            .join("download-inbox")
            .join("123-1-0")
            .join(&inspection.inspection_id)
            .join(&inspection.members[0].staged_name);
        fs::write(staged, b"tampered").unwrap();
        assert!(load(root.path(), "123-1-0", &inspection.inspection_id).is_err());
    }

    #[test]
    fn case_colliding_archive_members_never_publish() {
        let root = tempfile::TempDir::new().unwrap();
        let script = zip_bytes(&[("module.pyc", b"fixture")]);
        let outer = zip_bytes(&[("core.ts4script", &script), ("CORE.ts4script", &script)]);
        inbox_fixture(root.path(), &outer);
        assert!(inspect(root.path(), "123-1-0").is_err());
    }
}
