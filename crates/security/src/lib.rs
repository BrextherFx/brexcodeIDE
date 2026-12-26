use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CommandRisk {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandAssessment {
    pub risk: CommandRisk,
    pub reasons: Vec<String>,
    pub requires_approval: bool,
}

/// Checks whether a relative path targets a credential or secret artifact.
pub fn is_secret_path(rel_path: &Path) -> bool {
    let Some(name) = rel_path.file_name().and_then(|s| s.to_str()) else {
        return false;
    };
    let lower = name.to_ascii_lowercase();
    lower == ".env"
        || lower.starts_with(".env.")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
        || lower.ends_with(".pfx")
        || lower.ends_with(".p12")
}

/// Classifies a shell command for destructive operations, installs, network calls, or chaining.
pub fn classify_command(command: &str) -> CommandAssessment {
    let lower = command.to_ascii_lowercase();
    let mut risk = CommandRisk::Low;
    let mut reasons = Vec::new();

    if lower.contains("rm -rf")
        || lower.contains("rm -r")
        || lower.contains("rmdir /s")
        || lower.contains("git reset --hard")
        || lower.contains("git push --force")
        || lower.contains("mkfs")
        || lower.contains("format ")
    {
        risk = CommandRisk::High;
        reasons.push("destructive operation".to_string());
    }

    if command.contains("&&")
        || command.contains("||")
        || command.contains(';')
        || command.contains('|')
        || command.contains('`')
    {
        risk = CommandRisk::High;
        reasons.push("shell chaining or piping".to_string());
    }

    if lower.contains("npm install")
        || lower.contains("pnpm add")
        || lower.contains("pip install")
        || lower.contains("cargo install")
        || lower.contains("curl ")
        || lower.contains("wget ")
    {
        if risk == CommandRisk::Low {
            risk = CommandRisk::Medium;
        }
        reasons.push("package installation or network transfer".to_string());
    }

    CommandAssessment {
        risk,
        reasons,
        requires_approval: risk != CommandRisk::Low,
    }
}

/// Detects common API key or private key markers before text enters model prompts.
pub fn contains_secret_material(text: &str) -> bool {
    text.contains("-----BEGIN PRIVATE KEY-----")
        || text.contains("-----BEGIN RSA PRIVATE KEY-----")
        || text.contains("sk-ant-")
        || text.contains("AIzaSy")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_secret_paths_and_risky_commands() {
        assert!(is_secret_path(Path::new(".env")));
        assert!(is_secret_path(Path::new("certs/server.pem")));
        assert!(!is_secret_path(Path::new("src/main.rs")));

        let high = classify_command("git reset --hard HEAD");
        assert_eq!(high.risk, CommandRisk::High);
        assert!(high.requires_approval);

        let med = classify_command("pnpm add vitest");
        assert_eq!(med.risk, CommandRisk::Medium);
        assert!(med.requires_approval);

        let low = classify_command("cargo test");
        assert_eq!(low.risk, CommandRisk::Low);
        assert!(!low.requires_approval);
    }
}
