# BrexCode AI — Technical Architecture

## 1. Architectural Strategy

BrexCode AI runs on a **native Rust + GPUI desktop workbench (`upstream/rscode`)** over **VS Code `1.151.0` extensions & API semantics**, **Bun `1.4.5` extension host**, and **Zig `libghostty-vt` terminal emulation**, paired with BrexCode's decoupled **TypeScript AI orchestration (`apps/ai-engine`, `packages/*`)**, **SQLite FTS5 persistence**, **Tree-sitter WASM indexing**, and **Rust core worker (`crates/*`)**:

1. **Native Desktop Workbench (`upstream/rscode` -> `brexcode.exe`)**:
   - No Chromium/Electron shell for the IDE chrome: GPU-accelerated GPUI renders file explorer, tabs, syntax editor (`tree-sitter` + TextMate), command palette, Git view, status bar, and `libghostty-vt` integrated terminal directly on Windows (DirectX 12 + WebView2 child panes) and Linux (Vulkan + WebKitGTK).
   - Maintained outside `apps/` and `packages/` via repeatable hydration (`scripts/setup-rscode.ps1` / `setup-rscode.sh`) and branded via `scripts/apply-branding.mjs` (**乙-B** `.ico`/`.png`/GPUI `letterpress.svg`, `BrexCode` PE/installer metadata, Open VSX extensions gallery, and built-in `extensions/builtin/brexcode-ai`).
2. **BrexCode AI Sidebar & Sidecar Engine (`apps/brexcode-extension`, `apps/ai-sidebar-ui`, `apps/ai-engine`)**:
   - `brexcode-ai` activates inside the Bun extension host, mounts the React 19 + Tailwind CSS v4 Unslop/Aceternity sidebar (`apps/ai-sidebar-ui`) inside GPUI's native right-hand Secondary Side Bar (`Ctrl+L`), and spawns the embedded `ai-engine.cjs` server (`127.0.0.1:4389`, Bearer-authenticated) using Bun's `node:sqlite` + FTS5 + `@vscode/tree-sitter-wasm` + `brexcode-core`.

## 2. Six-Layer System Design

```text
+-------------------------------------------------------------------------+
| Layer A -- Native Desktop Workbench (Rust + GPUI + WebView2/WebKitGTK)  |
|  * File explorer, editor, TextMate/Tree-sitter, libghostty-vt terminal  |
|  * Built-in `brexcode-ai` extension in Secondary Side Bar (`Ctrl+L`)    |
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
- `apps/brexcode-extension` -> `shared-types` (+ bundled `ai-sidebar-ui`, **乙-B** icon, `BrexCode Dark` theme, `ai-engine.cjs`, `brexcode-core.exe`)
- `apps/desktop` -> legacy Electron/Monaco reference package (retained untouched for fallback testing)
- `crates/*` -> `security`, `filesystem`, `process-manager`, `git-engine`, `indexing`, `search`, `brexcode-core`
