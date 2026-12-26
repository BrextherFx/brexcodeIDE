# BrexCode AI

An AI-native desktop development environment for Windows and Linux built on **Code OSS (`microsoft/vscode` 1.112.0)**, **TypeScript**, **React + Tailwind CSS**, **SQLite (`node:sqlite` + FTS5)**, **Tree-sitter WASM**, and **Rust** core services.

## Architecture Overview

- `upstream/code-oss` — Separate upstream-tracked Code OSS fork (editor, explorer, integrated terminal, debugging, extension host, Git, LSP).
- `apps/brexcode-extension` — Built-in Code OSS extension contributing the secondary sidebar (`Ctrl+L` / `Ctrl+I`), inline autocomplete, `vscode.diff` review, live diagnostics forwarding, and Git Intelligence commands.
- `apps/ai-sidebar-ui` — React + TypeScript + Tailwind CSS v4 webview interface rendered inside Code OSS with Ask/Edit/Agent modes, Markdown/code copy blocks, `@file` context attachment, conversation drawer, and Model & Credential Manager.
- `apps/ai-engine` — Loopback HTTP/NDJSON AI runtime (`127.0.0.1:4389`) with Bearer token auth, streaming chat/agent orchestration, autocomplete, Git intelligence, and MCP server registry.
- `apps/extension-host` — Protocol bridge and MCP host surface.
- `packages/*` — Modular TypeScript packages (`shared-types`, `config`, `database`, `model-providers`, `tool-registry`, `codebase-indexer`, `code-retrieval`, `agent-core`, `mcp-client`, `ui-components`).
- `crates/*` — Rust workspace (`security`, `filesystem`, `indexing`, `search`, `process-manager`, `git-engine`, `brexcode-core` CLI binary).
- `resources/*` — BrexCode branding (`product.json` overlay), `BrexCode Dark` theme, SVG/ICO icons, and prompts.
- `tests/*` — Unit tests per package, `tests/integration` (TCP mock providers & security boundaries), `tests/agent-evals`, and `tests/e2e` (Playwright UI & engine workflow).
- `docs/*` — [Windows Build](docs/BUILD_WINDOWS.md), [Linux Build](docs/BUILD_LINUX.md), [AI Architecture](docs/AI_ARCHITECTURE.md), [Agent Architecture](docs/AGENT_ARCHITECTURE.md), [Model Providers](docs/MODEL_PROVIDERS.md), [Codebase Indexing](docs/CODEBASE_INDEXING.md), [MCP Integration](docs/MCP_INTEGRATION.md), and [Code OSS Licensing](docs/code-oss-licensing.md).

## Quick Start

```powershell
# 1. Verify toolchain prerequisites
pnpm check:prereqs

# 2. Install dependencies, build TS packages + Rust core, and run all checks
pnpm install
pnpm build
cargo build --bin brexcode-core --release
pnpm lint
pnpm test
cargo test --workspace

# 3. Launch Code OSS IDE with BrexCode AI Sidebar
.\scripts\launch-code-oss.ps1
```
