# BrexCode AI Architecture

## Overview

BrexCode AI separates editor presentation, AI orchestration, workspace indexing, native OS/process primitives, and persistence across clear IPC and localhost boundaries so the IDE remains modular, inspectable, and local-first.

```text
+-------------------------------------------------------------------+
|  Code OSS Workbench (upstream/code-oss + extensions/brexcode-ai)  |
|   - BrexCode Dark theme, Explorer, Editor, Terminal, Git, Diff    |
|   - Webview UI: apps/ai-sidebar-ui (React + Tailwind CSS v4)      |
+-------------------------------+-----------------------------------+
                                | HTTP / NDJSON + Bearer Token
                                v
+-------------------------------------------------------------------+
|  AI Engine Sidecar (apps/ai-engine @ 127.0.0.1:4389)              |
|   - routes: /health, /models/*, /workspaces/index,                |
|             /conversations/*, /agent/run, /patches/*              |
+--------+-----------------+------------------+---------------------+
         |                 |                  |
         v                 v                  v
+----------------+ +----------------+ +-----------------------------+
| @brexcode/     | | @brexcode/     | | @brexcode/                  |
| model-providers| | agent-core     | | codebase-indexer + retrieval|
+--------+-------+ +--------+-------+ +--------------+--------------+
         |                  |                        |
         v                  v                        v
  LM Studio / Ollama   @brexcode/tool-registry   @brexcode/database
  OpenAI / Anthropic   & crates/* (Rust)         (node:sqlite + FTS5)
  Google Gemini
```

## Module Responsibilities

- **`upstream/code-oss`**: Pinned VS Code OSS workbench (`1.112.0`), terminal (`node-pty`), extension host, SCM/Git, LSP diagnostics, and diff viewer.
- **`apps/brexcode-extension`**: Built-in Code OSS extension registering `brexcode.aiSidebar`, keyboard shortcuts (`Ctrl+L` / `Ctrl+I`), output logging, diagnostics forwarding, and `vscode.diff` integration.
- **`apps/ai-sidebar-ui`**: Bundled React/Tailwind IIFE webview for Ask/Edit/Agent chat, model configuration, context chips, patch review, and approval prompts.
- **`apps/ai-engine`**: Loopback HTTP + NDJSON streaming daemon protected by constant-time Bearer token validation (`authToken` / `BREXCODE_ENGINE_TOKEN`).
- **`packages/agent-core`**: Context construction with untrusted-content wrappers and sequential/parallel agent state machine.
- **`packages/model-providers`**: Unified provider abstraction and `ModelManager` with local-only enforcement.
- **`packages/codebase-indexer` & `packages/code-retrieval`**: Incremental workspace scanner, structural parser/chunker, FTS5 + symbol + vector hybrid retrieval.
- **`packages/tool-registry`**: Workspace-scoped filesystem, search, git, diagnostics, and command policy tools.
- **`packages/database`**: SQLite schema with migrations, transactions, `patch_snapshots`, FTS5 index, and `VACUUM INTO` backups.
- **`crates/*`**: Rust libraries & core worker for canonical path security, fast filesystem walking, lexical search, git status/diff, and sandboxed process execution.
