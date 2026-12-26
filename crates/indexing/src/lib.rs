use brexcode_filesystem::walk_workspace_files;
use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileSnapshot {
    pub relative_path: PathBuf,
    pub fingerprint: u64,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CodeChunk {
    pub relative_path: PathBuf,
    pub symbol_name: Option<String>,
    pub start_line: usize,
    pub end_line: usize,
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IncrementalDelta {
    pub changed: Vec<FileSnapshot>,
    pub removed: Vec<PathBuf>,
    pub unchanged_count: usize,
}

pub fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn scan_workspace_snapshots(workspace_root: &Path) -> io::Result<Vec<FileSnapshot>> {
    let files = walk_workspace_files(workspace_root)?;
    let mut snapshots = Vec::new();

    for rel in files {
        let abs = workspace_root.join(&rel);
        let bytes = fs::read(&abs)?;
        if bytes.contains(&0) || bytes.len() > 512 * 1024 {
            continue;
        }
        snapshots.push(FileSnapshot {
            relative_path: rel,
            fingerprint: fnv1a_64(&bytes),
            size_bytes: bytes.len() as u64,
        });
    }
    Ok(snapshots)
}

pub fn compute_incremental_delta(
    previous: &HashMap<PathBuf, u64>,
    current: &[FileSnapshot],
) -> IncrementalDelta {
    let mut changed = Vec::new();
    let mut unchanged_count = 0usize;
    let mut seen = HashMap::new();

    for snap in current {
        seen.insert(snap.relative_path.clone(), snap.fingerprint);
        match previous.get(&snap.relative_path) {
            Some(&prev_fp) if prev_fp == snap.fingerprint => unchanged_count += 1,
            _ => changed.push(snap.clone()),
        }
    }

    let removed = previous
        .keys()
        .filter(|path| !seen.contains_key(*path))
        .cloned()
        .collect();

    IncrementalDelta {
        changed,
        removed,
        unchanged_count,
    }
}

pub fn chunk_source_file(rel: &Path, content: &str, max_lines: usize) -> Vec<CodeChunk> {
    let lines: Vec<&str> = content.lines().collect();
    if lines.is_empty() {
        return Vec::new();
    }

    let mut chunks = Vec::new();
    let mut start = 0usize;

    while start < lines.len() {
        let end = (start + max_lines).min(lines.len());
        let slice = &lines[start..end];
        let symbol = slice.iter().find_map(|line| extract_symbol_name(line));
        chunks.push(CodeChunk {
            relative_path: rel.to_path_buf(),
            symbol_name: symbol,
            start_line: start + 1,
            end_line: end,
            content: slice.join("\n"),
        });
        start = end;
    }

    chunks
}

fn extract_symbol_name(line: &str) -> Option<String> {
    let trimmed = line.trim_start();
    for prefix in [
        "export async function ",
        "export function ",
        "async function ",
        "function ",
        "pub async fn ",
        "pub fn ",
        "fn ",
        "pub struct ",
        "struct ",
        "export class ",
        "class ",
        "def ",
    ] {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            let ident: String = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect();
            if !ident.is_empty() {
                return Some(ident);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tracks_incremental_changes_and_extracts_symbols() {
        let base = std::env::temp_dir().join(format!("brexcode-idx-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        fs::write(
            base.join("auth.ts"),
            "export function verifyUser() {\n  return true;\n}\n",
        )
        .unwrap();

        let snaps = scan_workspace_snapshots(&base).unwrap();
        assert_eq!(snaps.len(), 1);

        let mut prev = HashMap::new();
        let delta1 = compute_incremental_delta(&prev, &snaps);
        assert_eq!(delta1.changed.len(), 1);
        assert_eq!(delta1.unchanged_count, 0);

        prev.insert(snaps[0].relative_path.clone(), snaps[0].fingerprint);
        let delta2 = compute_incremental_delta(&prev, &snaps);
        assert_eq!(delta2.changed.len(), 0);
        assert_eq!(delta2.unchanged_count, 1);

        let chunks = chunk_source_file(
            Path::new("auth.ts"),
            "export function verifyUser() {\n  return true;\n}\n",
            40,
        );
        assert_eq!(chunks[0].symbol_name.as_deref(), Some("verifyUser"));

        let _ = fs::remove_dir_all(&base);
    }
}
