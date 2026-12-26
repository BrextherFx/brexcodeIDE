# BrexCode AI — Technical Architecture

## 1. Core Architectural Decision

BrexCode AI combines a **Code OSS fork** (for the desktop workbench, Monaco editor, integrated terminal, Git integration, debugging, and VS Code extension host) with a decoupled **TypeScript AI orchestration runtime** and **Rust native services**:

1. **Upstream Code OSS Fork (`upstream/code-oss`)**
   - Maintained as an independent upstream-based repository or Git submodule outside `packages/` and `apps/`.
   - Branded via `resources/branding/product.json`, `resources/icons/*`, and `resources/themes/brexcode-dark.json` using `scripts/apply-branding.mjs`.
   - Hosts BrexCode's custom UI through the built-in extension `apps/brexcode-extension` and an Auxiliary Bar / Sidebar Webview (`apps/ai-sidebar-ui`).

2. **React + Tailwind AI Sidebar (`apps/ai-sidebar-ui`)**
   - Compiled with Vite + React + TypeScript + Tailwind CSS into webview assets consumed by `apps/brexcode-extension`.
   - Communicates strictly through VS Code webview `postMessage` -> extension host -> `apps/ai-engine` RPC; it has zero direct filesystem or shell access.

3. **AI Orchestration Engine (`apps/ai-engine`)**
   - Runs as a local out-of-process TypeScript service (HTTP + NDJSON/SSE stream or stdio/IPC) isolating model calls, agent state machines, indexing, and SQLite state from the UI thread.

4. **Modular TypeScript Packages (`packages/*`)**
   - `shared-types`: Canonical protocol, model, conversation, tool, patch, and permission contracts.
   - `config`: Cross-platform app-data directory resolution (`%APPDATA%\BrexCode` on Windows, `$XDG_DATA_HOME/brexcode` / `$XDG_CONFIG_HOME/brexcode` on Linux), `.gitignore` + `.brexcodeignore` handling, and OS credential reference descriptors.
   - `database`: Local-first SQLite persistence (`node:sqlite` + FTS5) covering workspaces, conversations, messages, agent runs, tool calls, model configs, file index, code chunks, embeddings, and settings.
   - `model-providers`: Unified streaming + tool-calling + cancellation abstraction across local (LM Studio, Ollama, OpenAI-compatible) and cloud (OpenAI, Anthropic, Google Gemini) endpoints, plus task-based `ModelManager`.
   - `tool-registry`: Workspace-confined tool definitions, permission policy checks, timeouts, output truncation, and audit records.
   - `codebase-indexer` & `code-retrieval`: Incremental hash-based indexing, symbol extraction hooks, FTS5 lexical search, vector similarity, and hybrid reranking.
   - `agent-core`: Ask / Edit / Agent loop state machine, context builder, verification runner, and patch lifecycle (`generated` -> `applied` -> `verified`).
   - `mcp-client`: External MCP server discovery and per-tool authorization.
   - `ui-components`: Reusable React + Tailwind components for chat, diff cards, mode selectors, model selectors, and permission prompts.

5. **Rust Native Services (`crates/*`)**
   - `filesystem`: Canonical path validation, symlink escape prevention, and ignore-aware directory walking.
   - `indexing`: High-speed file scanning, deterministic hashing, and structural chunking foundations.
   - `search`: Fast token/regex repository search.
   - `process-manager`: Policy-checked subprocess execution with environment allowlists and timeouts.
   - `git-engine`: Git status, unified diff, and snapshot inspection helpers.
   - `security`: Command risk classification, path traversal verification, and secret-pattern scanning.

## 2. Trust & Process Boundaries

```
[ Code OSS Workbench ]
        │  (Extension API + Diff Editor + Terminal)
        ▼
[ apps/brexcode-extension ] ◄──postMessage──► [ apps/ai-sidebar-ui (React/Tailwind Webview) ]
        │  (Local HTTP / RPC)
        ▼
[ apps/ai-engine (Node.js 24 TypeScript) ]
   ├── packages/agent-core + model-providers (LM Studio, Ollama, OpenAI, Anthropic, Gemini)
   ├── packages/database (SQLite + FTS5)
   ├── packages/tool-registry ──► [ crates/* Rust Services ]
   └── packages/mcp-client ─────► [ External MCP Servers (per-tool approval) ]
```

## 3. Upstream Merge Strategy

- Never copy `microsoft/vscode` source files into `packages/` or `apps/`.
- Pin a known upstream release tag (for example `1.100.x`) in `scripts/setup-code-oss.ps1` / `.sh`.
- Keep all BrexCode customizations declarative:
  1. `resources/branding/product.json` overlay
  2. Built-in extension symlink/copy into `upstream/code-oss/extensions/brexcode-ai`
  3. Minimal patch series (if workbench chrome patches are later required) stored under `scripts/patches/` so rebasing on new Code OSS tags remains deterministic.
