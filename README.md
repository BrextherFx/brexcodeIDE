# BrexCode AI

An AI-native desktop development environment for Windows and Linux built on a **Code OSS** fork, **TypeScript** AI orchestration, **React + Tailwind CSS** AI sidebar UI, **SQLite** local persistence, and **Rust** core services.

## Architecture Overview

- `upstream/code-oss` — Separate upstream-tracked Code OSS fork (editor, workbench, explorer, integrated terminal, extension host, Git).
- `apps/brexcode-extension` — Built-in Code OSS extension integrating the BrexCode AI panel, inline edit commands, diff previews, and RPC bridge.
- `apps/ai-sidebar-ui` — React + TypeScript + Tailwind CSS interface rendered inside the Code OSS AI sidebar webview.
- `apps/ai-engine` — Out-of-process TypeScript AI runtime managing conversations, agent orchestration, context retrieval, tool execution, and local/cloud model providers.
- `apps/extension-host` — Protocol bridge and MCP host surface.
- `packages/*` — Modular TypeScript packages (`shared-types`, `config`, `database`, `model-providers`, `tool-registry`, `codebase-indexer`, `code-retrieval`, `agent-core`, `mcp-client`, `ui-components`).
- `crates/*` — Rust workspace (`filesystem`, `indexing`, `search`, `process-manager`, `git-engine`, `security`).
- `resources/*` — BrexCode branding (`product.json` overlay), dark theme, SVG icons, and default system prompts.
- `scripts/*` — Prerequisite checker, Code OSS setup/patch/branding scripts.
- `docs/*` — Technical architecture, Code OSS licensing checklist, security policy, and roadmap.

## Quick Start

```powershell
# 1. Check local build prerequisites (Node, pnpm, Rust, Python, MSVC/build tools)
pnpm check:prereqs

# 2. Install TypeScript dependencies and build all packages + apps
pnpm install
pnpm build

# 3. Run TypeScript & Rust test suites
pnpm test
pnpm test:rust
```

See [docs/architecture.md](docs/architecture.md) and [docs/code-oss-licensing.md](docs/code-oss-licensing.md) for Code OSS fork setup and build instructions.
