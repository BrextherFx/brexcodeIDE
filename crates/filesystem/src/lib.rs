use brexcode_security::is_secret_path;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedWorkspacePath {
    pub absolute_path: PathBuf,
    pub relative_path: PathBuf,
}

/// Resolves a candidate path strictly inside `workspace_root`, rejecting traversal and symlink escapes.
pub fn resolve_workspace_path(
    workspace_root: &Path,
    target: &Path,
) -> io::Result<ResolvedWorkspacePath> {
    let canonical_root = fs::canonicalize(workspace_root)?;
    let joined = if target.is_absolute() {
        target.to_path_buf()
    } else {
        canonical_root.join(target)
    };

    let mut existing = joined.clone();
    let mut missing_suffix: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        if let Some(name) = existing.file_name() {
            missing_suffix.push(name.to_os_string());
        }
        if !existing.pop() {
            return Err(io::Error::new(
                io::ErrorKind::NotFound,
                "no existing ancestor",
            ));
        }
    }

    let mut canonical_target = fs::canonicalize(&existing)?;
    for part in missing_suffix.into_iter().rev() {
        if part == ".." || part == "." {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "invalid relative segment",
            ));
        }
        canonical_target.push(part);
    }

    if !canonical_target.starts_with(&canonical_root) {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "path escapes workspace root",
        ));
    }

    let relative = canonical_target
        .strip_prefix(&canonical_root)
        .map_err(|e| io::Error::new(io::ErrorKind::PermissionDenied, e))?
        .to_path_buf();

    Ok(ResolvedWorkspacePath {
        absolute_path: canonical_target,
        relative_path: relative,
    })
}

/// Walks workspace files while skipping VCS, build, dependency, and secret directories/files.
pub fn walk_workspace_files(workspace_root: &Path) -> io::Result<Vec<PathBuf>> {
    let canonical_root = fs::canonicalize(workspace_root)?;
    let mut results = Vec::new();
    let mut stack = vec![canonical_root.clone()];

    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            let rel = match path.strip_prefix(&canonical_root) {
                Ok(r) => r.to_path_buf(),
                Err(_) => continue,
            };

            if is_default_ignored(&rel) || is_secret_path(&rel) {
                continue;
            }

            let file_type = entry.file_type()?;
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                stack.push(path);
            } else if file_type.is_file() {
                results.push(rel);
            }
        }
    }

    results.sort();
    Ok(results)
}

fn is_default_ignored(rel: &Path) -> bool {
    for comp in rel.components() {
        if let Component::Normal(os) = comp {
            let name = os.to_string_lossy();
            if matches!(
                name.as_ref(),
                ".git" | "node_modules" | "target" | "dist" | "out" | "build" | ".turbo"
            ) {
                return true;
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_traversal_and_ignores_secrets() {
        let base = std::env::temp_dir().join(format!("brexcode-fs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("src")).unwrap();
        fs::create_dir_all(base.join("node_modules/pkg")).unwrap();
        fs::write(base.join("src/lib.rs"), "pub fn ok() {}").unwrap();
        fs::write(base.join(".env"), "SECRET=1").unwrap();
        fs::write(base.join("node_modules/pkg/a.js"), "x").unwrap();

        let err = resolve_workspace_path(&base, Path::new("../escape.txt")).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);

        let files = walk_workspace_files(&base).unwrap();
        assert_eq!(files, vec![PathBuf::from("src").join("lib.rs")]);

        let _ = fs::remove_dir_all(&base);
    }
}
