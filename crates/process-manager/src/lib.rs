use brexcode_security::classify_command;
use std::io;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandOutput {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Runs an executable with explicit arguments inside a workspace after validating policy.
pub fn run_guarded_process(
    workspace_root: &Path,
    program: &str,
    args: &[&str],
    approved: bool,
) -> io::Result<CommandOutput> {
    let display = if args.is_empty() {
        program.to_string()
    } else {
        format!("{program} {}", args.join(" "))
    };
    let assessment = classify_command(&display);
    if assessment.requires_approval && !approved {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            format!("approval required: {}", assessment.reasons.join(", ")),
        ));
    }

    let mut cmd = Command::new(program);
    cmd.args(args).current_dir(workspace_root).env_clear();
    for key in [
        "PATH",
        "Path",
        "HOME",
        "USERPROFILE",
        "SystemRoot",
        "TEMP",
        "TMP",
    ] {
        if let Ok(val) = std::env::var(key) {
            cmd.env(key, val);
        }
    }

    let output = cmd.output()?;
    Ok(CommandOutput {
        exit_code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn denies_unapproved_risky_command() {
        let cwd = std::env::temp_dir();
        let err = run_guarded_process(&cwd, "pnpm", &["add", "zod"], false).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
    }
}
