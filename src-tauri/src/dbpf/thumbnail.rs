use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

use flate2::read::ZlibDecoder;

use super::{parse_file, ResourceEntry};

const MAX_THUMBNAIL_BYTES: usize = 512 * 1024;
const COMPRESSION_NONE: u16 = 0x0000;
const COMPRESSION_ZLIB: u16 = 0x5A42;

// Standard Sims 4 DBPF thumbnail resource type IDs (CAS, Build/Buy, Catalog THUM).
const THUMBNAIL_TYPES: &[u32] = &[
    0x3C1A_F1F2,
    0x3C2A_8647,
    0x5B28_2D45,
    0xCD9D_E247,
    0x0580_A2B4,
    0x16CA_6BC4,
    0x3BD4_5407,
];

const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const JPEG_MAGIC: &[u8; 3] = b"\xFF\xD8\xFF";

pub(crate) fn extract_thumbnail_data_uri(path: &Path) -> Result<Option<String>, String> {
    let metadata = match parse_file(path) {
        Ok(meta) => meta,
        Err(_) => return Ok(None),
    };

    let candidate = select_thumbnail_entry(&metadata.entries);
    let Some(entry) = candidate else {
        return Ok(None);
    };

    let stored_size = entry.stored_size as usize;
    if stored_size == 0 || stored_size > MAX_THUMBNAIL_BYTES {
        return Ok(None);
    }

    let mut file = File::open(path).map_err(|error| error.to_string())?;
    file.seek(SeekFrom::Start(u64::from(entry.offset)))
        .map_err(|error| error.to_string())?;

    let mut raw = vec![0u8; stored_size];
    file.read_exact(&mut raw)
        .map_err(|error| error.to_string())?;

    let decoded = match entry.compression.map(|c| c.compression_type) {
        None | Some(COMPRESSION_NONE) => raw,
        Some(COMPRESSION_ZLIB) => {
            let mut decoder = ZlibDecoder::new(raw.as_slice());
            let mut out = Vec::new();
            let mut limited = (&mut decoder).take((MAX_THUMBNAIL_BYTES + 1) as u64);
            if limited.read_to_end(&mut out).is_err() {
                return Ok(None);
            }
            if out.len() > MAX_THUMBNAIL_BYTES {
                return Ok(None);
            }
            out
        }
        Some(_) => return Ok(None),
    };

    let mime = if decoded.starts_with(PNG_MAGIC) {
        "image/png"
    } else if decoded.starts_with(JPEG_MAGIC) {
        "image/jpeg"
    } else {
        return Ok(None);
    };

    Ok(Some(format!(
        "data:{mime};base64,{}",
        encode_base64(&decoded)
    )))
}

fn select_thumbnail_entry(entries: &[ResourceEntry]) -> Option<&ResourceEntry> {
    for &wanted_type in THUMBNAIL_TYPES {
        if let Some(entry) = entries.iter().find(|entry| {
            !entry.deleted
                && entry.key.resource_type == wanted_type
                && entry.stored_size > 0
                && (entry.stored_size as usize) <= MAX_THUMBNAIL_BYTES
                && matches!(
                    entry.compression.map(|c| c.compression_type),
                    None | Some(COMPRESSION_NONE) | Some(COMPRESSION_ZLIB)
                )
        }) {
            return Some(entry);
        }
    }
    None
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let mut chunks = input.chunks_exact(3);
    for chunk in &mut chunks {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(chunk[1]) << 8) | u32::from(chunk[2]);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        out.push(TABLE[(n & 0x3F) as usize] as char);
    }
    match chunks.remainder() {
        [a] => {
            let n = u32::from(*a) << 16;
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push('=');
            out.push('=');
        }
        [a, b] => {
            let n = (u32::from(*a) << 16) | (u32::from(*b) << 8);
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
            out.push('=');
        }
        _ => {}
    }
    out
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use flate2::{write::ZlibEncoder, Compression};
    use tempfile::NamedTempFile;

    use super::*;

    fn write_test_dbpf(resource_type: u32, payload: &[u8], compressed: bool) -> NamedTempFile {
        let stored = if compressed {
            let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
            encoder.write_all(payload).expect("compress");
            encoder.finish().expect("finish zlib")
        } else {
            payload.to_vec()
        };

        let mut buf = vec![0u8; 96];
        buf[0..4].copy_from_slice(b"DBPF");
        buf[4..8].copy_from_slice(&2u32.to_le_bytes()); // major version 2
        buf[8..12].copy_from_slice(&1u32.to_le_bytes()); // minor version 1
        buf[36..40].copy_from_slice(&1u32.to_le_bytes()); // entry count = 1

        let data_offset = 96u32;
        buf.extend_from_slice(&stored);
        let index_offset = buf.len() as u64;

        let mut index = Vec::new();
        index.extend_from_slice(&0u32.to_le_bytes()); // flags = 0
        index.extend_from_slice(&resource_type.to_le_bytes());
        index.extend_from_slice(&0u32.to_le_bytes()); // group
        index.extend_from_slice(&0u32.to_le_bytes()); // instance high
        index.extend_from_slice(&1u32.to_le_bytes()); // instance low
        index.extend_from_slice(&data_offset.to_le_bytes());
        let stored_with_flag = (stored.len() as u32) | 0x8000_0000;
        index.extend_from_slice(&stored_with_flag.to_le_bytes());
        index.extend_from_slice(&(payload.len() as u32).to_le_bytes());
        let comp_type = if compressed {
            COMPRESSION_ZLIB
        } else {
            COMPRESSION_NONE
        };
        index.extend_from_slice(&comp_type.to_le_bytes());
        index.extend_from_slice(&1u16.to_le_bytes());

        let index_size = index.len() as u32;
        buf[44..48].copy_from_slice(&index_size.to_le_bytes());
        buf[64..72].copy_from_slice(&index_offset.to_le_bytes());
        buf.extend_from_slice(&index);

        let mut file = NamedTempFile::new().expect("temp dbpf");
        file.write_all(&buf).expect("write dbpf");
        file
    }

    #[test]
    fn extracts_uncompressed_and_zlib_png_thumbnails() {
        let mut png = Vec::from(PNG_MAGIC.as_slice());
        png.extend_from_slice(&[0x00, 0x00, 0x00, 0x0D, b'I', b'H', b'D', b'R']);

        let plain = write_test_dbpf(0x3C1A_F1F2, &png, false);
        let uri_plain = extract_thumbnail_data_uri(plain.path()).expect("plain");
        assert!(uri_plain
            .as_deref()
            .is_some_and(|v| v.starts_with("data:image/png;base64,")));

        let zipped = write_test_dbpf(0x3C2A_8647, &png, true);
        let uri_zipped = extract_thumbnail_data_uri(zipped.path()).expect("zlib");
        assert_eq!(uri_plain, uri_zipped);
    }

    #[test]
    fn ignores_non_image_payloads_safely() {
        let bad = write_test_dbpf(0x3C1A_F1F2, b"not-an-image-at-all", false);
        assert_eq!(extract_thumbnail_data_uri(bad.path()).expect("ok"), None);
    }
}
