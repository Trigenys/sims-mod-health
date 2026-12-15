// A process observation is not a game-launch lock. Unknown stays unknown.
fn classify(output: &[u8]) -> String {
    let output = String::from_utf8_lossy(output);
    let mut seen = false;
    for line in output.lines().filter(|line| !line.trim().is_empty()) {
        let Some(image) = line
            .trim_start()
            .strip_prefix('"')
            .and_then(|line| line.split_once('"'))
            .map(|pair| pair.0)
        else {
            return "unknown".into();
        };
        seen = true;
        let name = image.to_ascii_lowercase();
        if name.starts_with("ts4") && name.ends_with(".exe") {
            return "running".into();
        }
    }
    if seen {
        "not_detected".into()
    } else {
        "unknown".into()
    }
}

pub(crate) fn status() -> String {
    #[cfg(windows)]
    {
        use std::{os::windows::process::CommandExt, path::PathBuf, process::Command};
        let Some(root) = std::env::var_os("SystemRoot").map(PathBuf::from) else {
            return "unknown".into();
        };
        if !root.is_absolute() {
            return "unknown".into();
        }
        let output = Command::new(root.join("System32").join("tasklist.exe"))
            .args(["/FO", "CSV", "/NH"])
            .creation_flags(0x08000000)
            .output();
        match output {
            Ok(output) if output.status.success() => classify(&output.stdout),
            _ => "unknown".into(),
        }
    }
    #[cfg(not(windows))]
    {
        "unknown".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognizes_dx9_dx11_and_legacy_game_images() {
        for name in [
            "TS4.exe",
            "TS4_x64.exe",
            "TS4_DX9_x64.exe",
            "ts4_x64_dx9.exe",
        ] {
            assert_eq!(
                classify(format!("\"{name}\",\"123\",\"Console\"\n").as_bytes()),
                "running"
            );
        }
        assert_eq!(classify(b"\"explorer.exe\",\"42\"\n"), "not_detected");
        assert_eq!(classify(b"Access denied"), "unknown");
        assert_eq!(classify(b""), "unknown");
    }
}
