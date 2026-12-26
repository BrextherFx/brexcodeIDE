use brexcode_filesystem::walk_workspace_files;
use brexcode_security::contains_secret_material;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchHit {
    pub relative_path: PathBuf,
    pub line_number: usize,
    pub line_text: String,
}

/// Searches workspace files case-insensitively while skipping secret content.
pub fn search_workspace(
    workspace_root: &Path,
    query: &str,
    limit: usize,
) -> io::Result<Vec<SearchHit>> {
    let needle = query.trim().to_ascii_lowercase();
    if needle.is_empty() || limit == 0 {
        return Ok(Vec::new());
    }

    let files = walk_workspace_files(workspace_root)?;
    let mut hits = Vec::new();

    for rel in files {
        if hits.len() >= limit {
            break;
        }
        let abs = workspace_root.join(&rel);
        let Ok(content) = fs::read_to_string(&abs) else {
            continue;
        };
        if contains_secret_material(&content) {
            continue;
        }
        for (idx, line) in content.lines().enumerate() {
            if line.to_ascii_lowercase().contains(&needle) {
                hits.push(SearchHit {
                    relative_path: rel.clone(),
                    line_number: idx + 1,
                    line_text: line.trim().to_string(),
                });
                if hits.len() >= limit {
                    break;
                }
            }
        }
    }

    Ok(hits)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_matching_lines_and_skips_private_keys() {
        let base = std::env::temp_dir().join(format!("brexcode-search-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        fs::write(
            base.join("router.ts"),
            "export function loginHandler() {}\n",
        )
        .unwrap();
        fs::write(
            base.join("leak.txt"),
            "-----BEGIN PRIVATE KEY-----\nloginHandler\n",
        )
        .unwrap();

        let hits = search_workspace(&base, "loginHandler", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].relative_path, PathBuf::from("router.ts"));
        assert_eq!(hits[0].line_number, 1);

        let _ = fs::remove_dir_all(&base);
    }
}
