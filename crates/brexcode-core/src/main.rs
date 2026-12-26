use brexcode_filesystem::walk_workspace_files;
use brexcode_git_engine::{git_diff, git_status_porcelain};
use brexcode_indexing::scan_workspace_snapshots;
use brexcode_search::search_workspace;
use brexcode_security::{CommandRisk, classify_command};
use std::env;
use std::path::Path;
use std::process;

fn json_escape(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 2);
    out.push('"');
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                use std::fmt::Write;
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn risk_label(risk: CommandRisk) -> &'static str {
    match risk {
        CommandRisk::Low => "low",
        CommandRisk::Medium => "medium",
        CommandRisk::High => "high",
    }
}

fn run_cli(args: &[String]) -> Result<String, String> {
    let Some(cmd) = args.first().map(String::as_str) else {
        return Err(
            "Usage: brexcode-core <walk|search|index-scan|git-status|git-diff|check-command> ..."
                .to_string(),
        );
    };

    match cmd {
        "walk" => {
            let root = args.get(1).ok_or("walk requires <workspaceRoot>")?;
            let files = walk_workspace_files(Path::new(root)).map_err(|e| e.to_string())?;
            let items: Vec<String> = files
                .into_iter()
                .map(|p| json_escape(&p.to_string_lossy().replace('\\', "/")))
                .collect();
            Ok(format!("{{\"files\":[{}]}}", items.join(",")))
        }
        "index-scan" => {
            let root = args.get(1).ok_or("index-scan requires <workspaceRoot>")?;
            let snaps = scan_workspace_snapshots(Path::new(root)).map_err(|e| e.to_string())?;
            let items: Vec<String> = snaps
                .into_iter()
                .map(|s| {
                    format!(
                        "{{\"relativePath\":{},\"fingerprint\":\"{:016x}\",\"sizeBytes\":{}}}",
                        json_escape(&s.relative_path.to_string_lossy().replace('\\', "/")),
                        s.fingerprint,
                        s.size_bytes
                    )
                })
                .collect();
            Ok(format!("{{\"snapshots\":[{}]}}", items.join(",")))
        }
        "search" => {
            let root = args.get(1).ok_or("search requires <workspaceRoot>")?;
            let query = args.get(2).ok_or("search requires <query>")?;
            let limit: usize = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(20);
            let hits =
                search_workspace(Path::new(root), query, limit).map_err(|e| e.to_string())?;
            let items: Vec<String> = hits
                .into_iter()
                .map(|h| {
                    format!(
                        "{{\"relativePath\":{},\"lineNumber\":{},\"lineText\":{}}}",
                        json_escape(&h.relative_path.to_string_lossy().replace('\\', "/")),
                        h.line_number,
                        json_escape(&h.line_text)
                    )
                })
                .collect();
            Ok(format!("{{\"hits\":[{}]}}", items.join(",")))
        }
        "git-status" => {
            let root = args.get(1).ok_or("git-status requires <workspaceRoot>")?;
            let status = git_status_porcelain(Path::new(root)).map_err(|e| e.to_string())?;
            Ok(format!("{{\"status\":{}}}", json_escape(&status)))
        }
        "git-diff" => {
            let root = args.get(1).ok_or("git-diff requires <workspaceRoot>")?;
            let staged = args.iter().skip(2).any(|a| a == "--staged");
            let diff = git_diff(Path::new(root), staged).map_err(|e| e.to_string())?;
            Ok(format!("{{\"diff\":{}}}", json_escape(&diff)))
        }
        "check-command" => {
            let command = args[1..].join(" ");
            let assessment = classify_command(&command);
            let reasons: Vec<String> = assessment.reasons.iter().map(|r| json_escape(r)).collect();
            Ok(format!(
                "{{\"risk\":{},\"requiresApproval\":{},\"reasons\":[{}]}}",
                json_escape(risk_label(assessment.risk)),
                assessment.requires_approval,
                reasons.join(",")
            ))
        }
        other => Err(format!("Unknown subcommand: {other}")),
    }
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    match run_cli(&args) {
        Ok(json) => println!("{json}"),
        Err(err) => {
            eprintln!("{{\"error\":{}}}", json_escape(&err));
            process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_command_assessment_json() {
        let out = run_cli(&[
            "check-command".to_string(),
            "git".to_string(),
            "reset".to_string(),
            "--hard".to_string(),
        ])
        .unwrap();
        assert!(out.contains("\"risk\":\"high\""));
        assert!(out.contains("\"requiresApproval\":true"));
    }

    #[test]
    fn walks_and_searches_workspace_as_json() {
        let base = std::env::temp_dir().join(format!("brexcode-core-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("app.ts"), "export function helloBrex() {}\n").unwrap();

        let root_str = base.to_string_lossy().to_string();
        let walk_json = run_cli(&["walk".to_string(), root_str.clone()]).unwrap();
        assert!(walk_json.contains("app.ts"));

        let search_json =
            run_cli(&["search".to_string(), root_str, "helloBrex".to_string()]).unwrap();
        assert!(search_json.contains("\"lineNumber\":1"));

        let _ = std::fs::remove_dir_all(&base);
    }
}
