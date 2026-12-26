# BrexCode AI — Security Policy & Architecture

## 1. Security Boundaries

1. **Renderer / Webview Isolation**:
   - `apps/desktop/src/renderer` runs with `contextIsolation: true` and `nodeIntegration: false`, exposing only explicit IPC methods in `preload/index.ts`.
   - `apps/ai-sidebar-ui` runs inside a strict VS Code Webview CSP and communicates only via `postMessage`.
2. **Workspace Confinement**:
   - File reads, writes, patches, and indexing paths are canonicalized via `resolveWorkspacePath` (`packages/tool-registry` and `crates/filesystem`) to block `..` traversal and symlink escapes outside the opened workspace root.
   - Secret patterns (`.env`, `.env.*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`) are blocked from agent reads/writes and excluded from indexing.
3. **Command Execution Policy**:
   - Agent shell commands pass through `classifyShellCommand` (`packages/tool-registry` / `crates/security`).
   - `run_command` and `run_tests` default to `ask`, requiring explicit approval before execution.
   - Destructive commands, shell chaining (`&&`, `||`, `;`, `|`, backticks), package installs, and network downloads are flagged and gated.
4. **Prompt Injection Defense**:
   - Repository files, comments, terminal outputs, and external tool outputs are delimited in `<untrusted_workspace_*>` tags and never elevated to system instructions.
5. **Credential Isolation**:
   - SQLite `model_configs` stores only `credential_ref` identifiers, never raw API secrets.
   - **Current gap**: `CompositeSecretResolver` currently resolves `env:` variables and volatile memory; OS-native credential storage (Windows Credential Manager / Linux `libsecret`) is tracked as **Planned (P3-01)**, and loopback `ai-engine` session token authentication is tracked as **Planned (P1-01)**.

## 2. Default Permission Matrix

| Operation | Default Policy |
| --- | --- |
| Read workspace files | `allow` (workspace-scoped, non-secret) |
| Search project / find symbols / git diff | `allow` |
| Propose code patches (`write_file`, `apply_patch`) | `review` |
| Run tests / run terminal commands | `ask` |
| Dependency installs / destructive commands / network tools | `ask` (explicit approval) |
| External files outside workspace / credentials | `deny` |
| MCP third-party tools | `ask` (per-tool policy) |

## 3. Reporting Security Issues

Do not open public issues with live credentials or unpatched exploits. Document reproducible steps, affected package/crate, and impact privately to the project maintainers.
