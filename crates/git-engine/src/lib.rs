use brexcode_filesystem::resolve_workspace_path;
use std::io;
use std::path::Path;
use std::process::Command;

pub fn git_status_porcelain(workspace_root: &Path) -> io::Result<String> {
    let resolved = resolve_workspace_path(workspace_root, Path::new("."))?;
    let out = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(&resolved.absolute_path)
        .output()?;
    if !out.status.success() {
        return Err(io::Error::other(
            String::from_utf8_lossy(&out.stderr).into_owned(),
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn git_diff(workspace_root: &Path, staged: bool) -> io::Result<String> {
    let resolved = resolve_workspace_path(workspace_root, Path::new("."))?;
    let mut args = vec!["diff"];
    if staged {
        args.push("--cached");
    }
    let out = Command::new("git")
        .args(&args)
        .current_dir(&resolved.absolute_path)
        .output()?;
    if !out.status.success() {
        return Err(io::Error::other(
            String::from_utf8_lossy(&out.stderr).into_owned(),
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_workspace_dir() {
        let err = git_status_porcelain(Path::new("/nonexistent-brexcode-repo-xyz")).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::NotFound);
    }
}
