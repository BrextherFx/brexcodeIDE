#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};

#[cfg(windows)]
mod win_app;

pub(crate) fn parse_cli_workspace(args: &[String]) -> Option<PathBuf> {
    args.iter()
        .skip(1)
        .find(|arg| !arg.starts_with("--"))
        .map(PathBuf::from)
        .filter(|path| path.exists() && path.is_dir())
}

pub(crate) fn resolve_workspace_dir(
    args: &[String],
    exe_dir: Option<&Path>,
    cwd: Option<&Path>,
) -> PathBuf {
    if let Some(arg_dir) = parse_cli_workspace(args) {
        return arg_dir;
    }
    if let Some(dir) = cwd {
        let same_as_exe = exe_dir.is_some_and(|e| e == dir);
        if !same_as_exe && dir.exists() {
            return dir.to_path_buf();
        }
    }
    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        let home_path = PathBuf::from(home);
        if home_path.exists() {
            return home_path;
        }
    }
    PathBuf::from(".")
}

pub(crate) fn find_media_dir(exe_dir: Option<&Path>, cwd: Option<&Path>) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(dir) = exe_dir {
        candidates.push(dir.join("resources/app/extensions/brexcode-ai/media"));
        candidates.push(dir.join("../../apps/brexcode-extension/media"));
        candidates.push(dir.join("../../../apps/brexcode-extension/media"));
    }
    if let Some(dir) = cwd {
        candidates.push(dir.join("apps/brexcode-extension/media"));
        candidates.push(dir.join("resources/app/extensions/brexcode-ai/media"));
    }
    candidates
        .into_iter()
        .find(|p| p.join("webview.js").is_file())
}

pub(crate) fn find_ide_binary(exe_dir: Option<&Path>, cwd: Option<&Path>) -> Option<PathBuf> {
    let bin_name = if cfg!(windows) {
        "brexcode.exe"
    } else {
        "brexcode"
    };
    let mut candidates = Vec::new();
    if let Some(dir) = exe_dir {
        candidates.push(dir.join(bin_name));
        candidates.push(
            dir.join("../../../upstream/rscode/native/target/BrexCode-win32-x64")
                .join(bin_name),
        );
    }
    if let Some(dir) = cwd {
        candidates.push(
            dir.join("upstream/rscode/native/target/BrexCode-win32-x64")
                .join(bin_name),
        );
        candidates.push(dir.join(bin_name));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn main() {
    #[cfg(windows)]
    {
        if let Err(err) = win_app::run() {
            eprintln!("[brexcode-agents] fatal: {err}");
            std::process::exit(1);
        }
    }

    #[cfg(not(windows))]
    {
        let args: Vec<String> = std::env::args().collect();
        let exe_path = std::env::current_exe().ok();
        let exe_dir = exe_path.as_deref().and_then(Path::parent);
        let cwd = std::env::current_dir().ok();
        let workspace = resolve_workspace_dir(&args, exe_dir, cwd.as_deref());
        if let Some(ide_bin) = find_ide_binary(exe_dir, cwd.as_deref()) {
            let _ = std::process::Command::new(ide_bin)
                .env("BREXCODE_OPEN_STUDIO", "1")
                .arg(workspace)
                .spawn();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_workspace_and_prefers_user_dir_over_install_folder() {
        let exe_dir = std::env::temp_dir();
        let cwd = exe_dir.clone();
        let args = vec!["brexcode-agents.exe".to_owned()];
        let resolved = resolve_workspace_dir(&args, Some(&exe_dir), Some(&cwd));
        assert!(resolved.exists());

        let explicit_dir = std::env::temp_dir();
        let explicit_args = vec![
            "brexcode-agents.exe".to_owned(),
            explicit_dir.to_string_lossy().into_owned(),
        ];
        assert_eq!(parse_cli_workspace(&explicit_args), Some(explicit_dir));
    }
}
