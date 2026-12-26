# BrexCode AI — Technical Architecture

## 1. Architectural Strategy

BrexCode AI uses **Visual Studio Code OSS (`upstream/code-oss` `1.112.0`)** as the primary desktop IDE foundation (editor, workbench, file explorer, integrated terminal, debugging, Git, LSP, and extension host), paired with decoupled **TypeScript AI orchestration**, **SQLite persistence (`node:sqlite` + FTS5)**, and **Rust native core services (`crates/*` + `brexcode-core`)**:

1. **Primary IDE Foundation (`upstream/code-oss` + `apps/brexcode-extension`)**:
   - Maintained separately from `apps/` and `packages/`, branded via `resources/branding/product.json overlay`, `resources/themes/brexcode-dark.json`, and `resources/icons/*` (`scripts/apply-branding.mjs`), with `extensionsGallery` pointed at OpenVSX and built-in GitHub Copilot UI surfaces suppressed via `configurationDefaults`.
   - Hosts BrexCode's React + Tailwind CSS UI (`apps/ai-sidebar-ui`, compiled to a strict CSP-compliant IIFE webview bundle) inside the right-hand Secondary Side Bar (`brexcode.aiSidebar`, `Ctrl+L` / `Ctrl+I`) plus inline autocomplete (`InlineCompletionItemProvider`), `vscode.diff`, live workspace diagnostics forwarding, and Git Intelligence commands.
2. **Legacy / Experimental Fallback (`apps/desktop`)**:
   - Retained as a standalone Electron + Monaco prototype packaged to `release/BrexCode-win32-x64/BrexCode.exe`.

## 2. Six-Layer System Design

```text
+-------------------------------------------------------------------------+
| Layer A -- Desktop Surface                                              |
|  * Code OSS Workbench + apps/brexcode-extension + apps/ai-sidebar-ui    |
+-------------------------------+-----------------------------------------+
                                | Webview postMessage -> Bearer HTTP/NDJSON
+-------------------------------v-----------------------------------------+
| Layer B -- AI Orchestration (apps/ai-engine + packages/agent-core)      |
|  * Conversations, token-budgeted ContextBuilder, .brexcoderules,        |
|    Planner/Researcher/Coder/Debugger/Reviewer/Tester stages,            |
|    loop & consecutive-failure detection, verification, parallel agents  |
+-------------------------------------------------------------------------+
| Layer C -- Code Intelligence & Rust Core (indexer, retrieval, crates/*) |
|  * @vscode/tree-sitter-wasm AST parsing (TS/TSX/JS/Rust/Python/Go/CSS)  |
|  * Incremental SHA-256 index + SQLite FTS5 + embedding model versioning |
|  * Hybrid retrieval: FTS5 BM25 + AST symbols + local import graph + vec |
|  * Compiled Rust worker (`brexcode-core`): fast walk, search, git, check|
+-------------------------------------------------------------------------+
| Layer D -- Model Integration (packages/model-providers)                 |
|  * Streaming + tool calls + retries/backoff + fallback routing + probe  |
|  * Local: LM Studio, Ollama, OpenAI-compatible + local-only enforcement |
|  * Cloud: OpenAI, Anthropic, Google Gemini                              |
+-------------------------------------------------------------------------+
| Layer E -- Tool & MCP Execution (packages/tool-registry, mcp-client)    |
|  * Workspace confinement, secret blocks, shell classifier, approval gate|
|  * `get_diagnostics`, rollback snapshots, stdio/HTTP JSON-RPC 2.0 MCP   |
+-------------------------------------------------------------------------+
| Layer F -- Persistence & Secrets (packages/database, packages/config)   |
|  * SQLite migrations (0001..0003), transactions, `VACUUM INTO` backups  |
|  * Windows DPAPI & Linux `libsecret` (`secret-tool`) encrypted vault    |
+-------------------------------------------------------------------------+
```

## 3. Monorepo Dependency Map

- `packages/shared-types` *(leaf)*
- `packages/config` -> `shared-types`
- `packages/database` -> `shared-types`
- `packages/mcp-client` -> `shared-types`
- `packages/ui-components` -> `shared-types`
- `packages/model-providers` -> `config`, `shared-types`
- `packages/tool-registry` -> `config`, `shared-types` (plus runtime bridge to `brexcode-core`)
- `packages/codebase-indexer` -> `config`, `database`, `shared-types`, `@vscode/tree-sitter-wasm`
- `packages/code-retrieval` -> `database`, `shared-types`
- `packages/agent-core` -> `code-retrieval`, `database`, `model-providers`, `shared-types`, `tool-registry`
- `apps/ai-engine` -> `agent-core`, `code-retrieval`, `codebase-indexer`, `config`, `database`, `mcp-client`, `model-providers`, `shared-types`, `tool-registry`
- `apps/extension-host` -> `mcp-client`, `shared-types`
- `apps/ai-sidebar-ui` -> `shared-types`, `ui-components`
- `apps/brexcode-extension` -> `shared-types` (+ bundled `ai-sidebar-ui`, icon, theme sync)
- `apps/desktop` -> `ai-engine`, `config`, `shared-types`, `tool-registry`, `ui-components`
- `crates/*` -> `security`, `filesystem`, `process-manager`, `git-engine`, `indexing`, `search`, `brexcode-core` (CLI worker binary)
