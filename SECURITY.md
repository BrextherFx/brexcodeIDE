# BrexCode AI — Security Policy & Architecture

## 1. Security Boundaries

1. **Renderer / Webview Isolation**:
   - `apps/ai-sidebar-ui` runs inside a strict VS Code Webview CSP (`default-src 'none'`, nonce-gated scripts, zero inline event handlers, React-escaped Markdown rendering) and communicates exclusively via `postMessage`.
   - `apps/ai-engine` listens strictly on `127.0.0.1` (`localhost`) and enforces constant-time Bearer token authentication (`timingSafeEqual`) when `authToken` / `BREXCODE_ENGINE_TOKEN` is configured.
2. **Workspace Confinement**:
   - File reads, writes, patches, diagnostics, and indexing paths are canonicalized via `resolveWorkspacePath` (`packages/tool-registry` and `crates/filesystem`) to reject `..` traversal, outside absolute paths, and symlink escapes.
   - Secret patterns (`.env`, `.env.*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.db*`) are blocked from agent reads/writes and excluded from indexing and Rust search.
3. **Command Execution Policy**:
   - Model-generated shell commands pass through `classifyShellCommand` (`packages/tool-registry` / `crates/security`).
   - `run_command` and `run_tests` default to `ask`, requiring explicit per-call approval before execution.
   - Destructive commands (`rm -rf`, `git reset --hard`, `rmdir /s`), shell chaining (`&&`, `||`, `;`, `|`, backticks), package installs, and network transfers are flagged and blocked unless approved.
4. **Prompt Injection Defense**:
   - Repository files, `.brexcoderules`, terminal outputs, git diffs, and MCP tool responses are enclosed inside explicit `<untrusted_*>` delimiters and treated strictly as data.
5. **Credential Isolation**:
   - SQLite `model_configs` stores only opaque `credentialRef` identifiers (`env:OPENAI_API_KEY`, `os:openai`), never raw API keys.
   - `OsSecureCredentialStore` (`packages/config`) encrypts secrets on Windows via Windows DPAPI CurrentUser (`ProtectedData` over stdin so keys never appear on command lines) and delegates to `libsecret` (`secret-tool`) on Linux.
   - `/credentials/status` returns boolean presence only; secrets are never returned to the frontend or injected into LLM context.
6. **External MCP Trust Boundaries**:
   - Discovered MCP server tools (`packages/mcp-client`) undergo JSON schema validation and default to `ask` unless explicitly configured, with every call logged and size-bounded.

## 2. Default Permission Matrix

| Operation | Default Policy |
| --- | --- |
| Read workspace files | `allow` (workspace-scoped, non-secret) |
| Search project / find symbols / git diff / get diagnostics | `allow` |
| Propose code patches (`write_file`, `apply_patch`) | `review` (pre-edit SQLite snapshot created before write) |
| Run tests / run terminal commands | `ask` |
| Dependency installs / destructive commands / network tools | `ask` (explicit approval) |
| External files outside workspace / credentials | `deny` |
| MCP third-party tools | `ask` (per-tool policy) |

## 3. Reporting Security Issues

Do not open public issues with live credentials or unpatched exploits. Document reproducible steps, affected package/crate, and impact privately to the project maintainers.
