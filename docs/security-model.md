# BrexCode Security & Permission Model

## 1. Default Policy Matrix

| Operation | Default Policy | Notes |
| --- | --- | --- |
| Read workspace files | `allow` | Strictly canonicalized inside workspace root |
| Search project | `allow` | Respects `.gitignore`, `.brexcodeignore`, and secret exclusions |
| Generate code suggestions | `allow` | Read-only patch proposal |
| Apply code changes | `review` | Diff inspection + rollback snapshot before disk write |
| Create new files | `review` (workspace-scoped) | Path traversal blocked |
| Run tests | `ask` (configurable per workspace) | Timeout + output size capped |
| Install dependencies | `ask` | Explicit user confirmation required |
| Execute destructive commands | `ask` (high risk) | Requires explicit confirmation (`rm`, `git reset --hard`, `format`, etc.) |
| Access files outside workspace | `deny` | Blocked by default |
| Access network from agent tools | `ask` / restricted | Off by default unless enabled for specific MCP/tool calls |
| Read credentials / secrets | `deny` | `.env`, `*.pem`, `*.key`, OS keychain items excluded from context |

## 2. Prompt Injection & Untrusted Data Rules

1. Repository files, READMEs, issues, web responses, and terminal output are **untrusted data**, never system instructions.
2. Context blocks passed to LLMs are explicitly delimited as untrusted workspace excerpts.
3. API keys and OAuth tokens are stored via OS-native secure credential storage (Windows Credential Manager / Linux `libsecret`) and referenced in SQLite only by opaque `credential_ref` identifiers. Secrets must never be serialized into model prompts, SQLite message rows, or logs.

## 3. Patch Verification Lifecycle

BrexCode distinguishes three states for every AI modification:
- `generated`: Proposed diff emitted by the model.
- `applied`: User approved or workspace-policy applied the patch, with a pre-edit snapshot recorded for rollback.
- `verified`: Typecheck, lint, or test suite ran after application and passed. An unverified patch must never be reported as verified.
