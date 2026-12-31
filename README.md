<p align="center">
  <img src="resources/icons/brexcode-banner.png" alt="BrexCode — Native Rust AI IDE" width="100%" />
</p>

<p align="center">
  <strong>Native Rust + GPUI AI-native development environment for Windows and Linux</strong><br />
  <a href="https://github.com/BrextherFx/brexcodeIDE/releases">Releases</a> &middot;
  <a href="ARCHITECTURE.md">Architecture</a> &middot;
  <a href="docs/BUILD_WINDOWS.md">Windows Build</a> &middot;
  <a href="docs/BUILD_LINUX.md">Linux Build</a> &middot;
  <a href="PROJECT_STATUS.md">Status</a>
</p>

---

## Overview

**BrexCode** is a fast, local-first AI code editor and autonomous engineering workbench powered by a **native Rust + GPUI workbench** ([rokartur/rscode](https://github.com/rokartur/rscode)), a standalone full-screen **BrexCode Agents** desktop window (`brexcode-agents.exe`), **Bun extension host**, and **Zig `libghostty-vt` terminal**, integrated with BrexCode's **TypeScript AI orchestration engine**, **SQLite FTS5**, **Tree-sitter WASM**, and **Rust core worker crates**. It runs locally offline via **LM Studio** and **Ollama**, and connects to **OpenAI**, **Anthropic**, **Google Gemini**, or custom OpenAI-compatible endpoints.

<p align="center">
  <img src="resources/icons/brexcode-1024.png" alt="BrexCode 乙 Emblem" width="96" />
</p>

<p align="center">
  <img src="docs/screenshots/brexcode-agents.png" alt="BrexCode Agents desktop launcher" width="90%" />
</p>

## Downloads

Prebuilt binaries are published on [GitHub Releases](https://github.com/BrextherFx/brexcodeIDE/releases):

| Platform | Package | Artifact |
| --- | --- | --- |
| **Windows x64** | Setup Installer | `BrexCode-<version>-win32-x64-Setup.exe` |
| **Windows x64** | Portable ZIP | `BrexCode-<version>-win32-x64-portable.zip` |
| **Linux x64** | Debian / Ubuntu | `*.deb` (via GitHub Actions Release workflow) |
| **Linux x64** | Fedora / RHEL | `*.rpm` (via GitHub Actions Release workflow) |
| **Linux x64** | Portable Tarball | `BrexCode-<version>-linux-x64-portable.tar.gz` |

## Key Capabilities

| Area | Capabilities |
| --- | --- |
| **Standalone Agent Studio (Default Entrypoint)** | Launching BrexCode opens full-screen **BrexCode Agents** (`brexcode-agents.exe`) first by default; the top `[ Agent \| IDE ]` switch, `Files (IDE)`, `Terminal`, and `Open IDE` open a separate `brexcode.exe` IDE window sharing the authenticated AI engine and SQLite history (`--ide` / `-Ide` opens the IDE directly) |
| **Native Rust Workbench** | GPU-rendered GPUI editor, file explorer, command palette, TextMate + Tree-sitter highlighting, `libghostty-vt` integrated terminal, Git view, Open VSX extensions, WebView2/WebKitGTK sidebars, and `BrexCode Dark` theme |
| **Three AI Modes** | **Ask** (read-only Q&A), **Edit** (scoped side-by-side diffs with rollback), **Agent** (multi-step planning, file edits, diagnostics, and verified test execution) |
| **Local Model Server & Telemetry** | Real-time CPU / RAM / GPU usage telemetry, `Connect` endpoint & masked key, catalog + GGUF model management, and runtime configuration inside both `BrexCode Agents` and the IDE |
| **Codebase Intelligence** | Incremental `@vscode/tree-sitter-wasm` AST indexing, SQLite FTS5 lexical search, dependency graph retrieval, `.brexcoderules`, and token-budgeted context assembly |
| **Model & Credential Vault** | Per-role routing (`chat`, `coding`, `agent`, `autocomplete`, `embeddings`, `code_review`), fallback chains, local-only mode, Windows DPAPI / Linux `libsecret` key storage |
| **Security & Tool Policy** | Workspace-confined file access, symlink escape prevention, shell command approval prompts, SQLite pre-edit `patch_snapshots`, and MCP JSON-RPC 2.0 tool gating |
| **Design System** | Crisp dark Graphite surfaces (`#0e0e11` / `#131316` / `#161619`) built with `aiforui.dev` / `tasteskill.dev` / `interfaces.dev` optical ergonomics, `transitions.dev` search & command-line skeleton shimmers (`Ctrl+K` palette), [unslop](https://github.com/heydamir/unslop) contrast tokens, and [Aceternity UI](https://ui.aceternity.com/) `DotBackground`, `Spotlight`, `BackgroundBeams`, buttons, and vanish prompt controls |

## Repository Structure

| Path | Responsibility |
| --- | --- |
| `upstream/rscode` | Hydrated native Rust + GPUI workbench over VS Code `1.151.0` (`scripts/setup-rscode.*` + `scripts/apply-branding.mjs`) |
| `apps/brexcode-extension` | Built-in workbench extension (`Ctrl+L` sidebar, `Ctrl+I` inline edit, inline completions, diff review, diagnostics, Git intelligence) |
| `apps/ai-sidebar-ui` | React 19 + TypeScript + Tailwind CSS v4 webview sidebar UI |
| `apps/ai-engine` | Localhost HTTP/NDJSON AI server (`127.0.0.1:4389`) running on Bun/Node with Bearer token authentication |
| `packages/*` | Shared TypeScript modules (`shared-types`, `config`, `database`, `model-providers`, `tool-registry`, `codebase-indexer`, `code-retrieval`, `agent-core`, `mcp-client`, `ui-components`) |
| `crates/*` | Rust workspace (`security`, `filesystem`, `indexing`, `search`, `process-manager`, `git-engine`, `brexcode-core`, `brexcode-agents`) |
| `resources/*` | Custom `乙` emblem icons (`.svg`, `.ico`, `.png`, Inno `.bmp`, GPUI `brexcode-gpui-letterpress.svg`), branding overlays, `BrexCode Dark` theme, and default prompts |
| `tests/*` | Package unit tests, loopback TCP provider/security integration tests, agent eval benchmarks, and Playwright headless Chromium E2E tests |

## Development Setup

```powershell
# 1. Verify workspace prerequisites
pnpm check:prereqs

# 2. Install dependencies, build BrexCode crates & packages, and run tests
pnpm install
cargo build --bin brexcode-core --bin brexcode-agents --release
pnpm build
pnpm typecheck
pnpm lint
pnpm test
cargo test --workspace

# 3. Hydrate, brand, build native GPUI BrexCode, and launch on Windows
.\scripts\setup-rscode.ps1
.\scripts\build-win-exe.ps1 -SkipSetup
.\scripts\launch-brexcode.ps1          # Launches BrexCode Agents first
.\scripts\launch-brexcode.ps1 -Ide     # Launches BrexCode IDE directly
```

## Packaging Releases

```powershell
# Build Windows Setup Installer (.exe) and Portable (.zip) into release/
.\scripts\package-release-win.ps1 -Version "0.2.2"
```

See [docs/BUILD_WINDOWS.md](docs/BUILD_WINDOWS.md) and [docs/BUILD_LINUX.md](docs/BUILD_LINUX.md) for platform build requirements and CI release workflows.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) &mdash; System layers and IPC boundaries
- [PROJECT_STATUS.md](PROJECT_STATUS.md) &mdash; Component verification status
- [CHANGELOG.md](CHANGELOG.md) &mdash; Release history
- [SECURITY.md](SECURITY.md) &mdash; Threat model, sandboxing, and credential policies
- [docs/AGENT_ARCHITECTURE.md](docs/AGENT_ARCHITECTURE.md) &mdash; Agent loop, tool schemas, and rollback
- [docs/CODEBASE_INDEXING.md](docs/CODEBASE_INDEXING.md) &mdash; Tree-sitter + SQLite FTS5 hybrid retrieval
- [docs/MODEL_PROVIDERS.md](docs/MODEL_PROVIDERS.md) &mdash; Local and cloud provider adapters
- [docs/MCP_INTEGRATION.md](docs/MCP_INTEGRATION.md) &mdash; Model Context Protocol registry
- [docs/code-oss-licensing.md](docs/code-oss-licensing.md) &mdash; Upstream license and redistribution terms
