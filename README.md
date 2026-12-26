<p align="center">
  <img src="resources/icons/brexcode-banner.png" alt="BrexCode — Local-first AI development environment" width="100%" />
</p>

<p align="center">
  <strong>AI-native desktop development environment for Windows and Linux</strong><br />
  <a href="https://github.com/BrextherFx/brexcodeIDE/releases">Releases</a> &middot;
  <a href="ARCHITECTURE.md">Architecture</a> &middot;
  <a href="docs/BUILD_WINDOWS.md">Windows Build</a> &middot;
  <a href="docs/BUILD_LINUX.md">Linux Build</a> &middot;
  <a href="PROJECT_STATUS.md">Status</a>
</p>

---

## Overview

**BrexCode** is a local-first AI code editor and autonomous engineering workbench built with **TypeScript**, **React**, **Tailwind CSS**, **SQLite FTS5**, **Tree-sitter WASM**, **Rust**, and an open-source Code OSS workbench core. It supports offline local inference via **LM Studio** and **Ollama** alongside **OpenAI**, **Anthropic**, **Google Gemini**, and custom OpenAI-compatible endpoints.

<p align="center">
  <img src="resources/icons/brexcode-1024.png" alt="BrexCode 乙 Emblem" width="96" />
</p>

## Downloads

Prebuilt binaries are published on [GitHub Releases](https://github.com/BrextherFx/brexcodeIDE/releases):

| Platform | Package | Artifact |
| --- | --- | --- |
| **Windows x64** | Setup Installer | `BrexCode-<version>-win32-x64-Setup.exe` |
| **Windows x64** | Portable ZIP | `BrexCode-<version>-win32-x64-portable.zip` |
| **Linux x64** | Debian / Ubuntu | `*.deb` |
| **Linux x64** | Fedora / RHEL | `*.rpm` |
| **Linux x64** | Portable Tarball | `BrexCode-<version>-linux-x64-portable.tar.gz` |

## Key Capabilities

| Area | Capabilities |
| --- | --- |
| **Workbench & Editor** | Full Code OSS editor, explorer, integrated terminal, debugging, Git view, LSP support, Open VSX extensions, and Graphite `BrexCode Dark` theme |
| **Three AI Modes** | **Ask** (read-only Q&A), **Edit** (scoped side-by-side diffs with rollback), **Agent** (multi-step planning, file edits, diagnostics, and verified test execution) |
| **Codebase Intelligence** | Incremental `@vscode/tree-sitter-wasm` AST indexing, SQLite FTS5 lexical search, dependency graph retrieval, `.brexcoderules`, and token-budgeted context assembly |
| **Model & Credential Vault** | Per-role routing (`chat`, `coding`, `agent`, `autocomplete`, `embeddings`, `code_review`), fallback chains, local-only mode, Windows DPAPI / Linux `libsecret` key storage |
| **Security & Tool Policy** | Workspace-confined file access, symlink escape prevention, shell command approval prompts, SQLite pre-edit `patch_snapshots`, and MCP JSON-RPC 2.0 tool gating |
| **Design System** | Neutral Graphite UI surfaces (`#111113` / `#161618` / `#19191c`) following [unslop](https://github.com/heydamir/unslop) principles paired with [Aceternity UI](https://ui.aceternity.com/) interactive controls |

## Repository Structure

| Path | Responsibility |
| --- | --- |
| `upstream/code-oss` | Upstream-tracked workbench core hydrated and branded via `scripts/apply-branding.mjs` |
| `apps/brexcode-extension` | Built-in workbench extension (`Ctrl+L` sidebar, `Ctrl+I` inline edit, inline completions, diff review, diagnostics, Git intelligence) |
| `apps/ai-sidebar-ui` | React + TypeScript + Tailwind CSS v4 webview sidebar UI |
| `apps/ai-engine` | Localhost HTTP/NDJSON AI server (`127.0.0.1:4389`) with Bearer token authentication |
| `packages/*` | Shared TypeScript modules (`shared-types`, `config`, `database`, `model-providers`, `tool-registry`, `codebase-indexer`, `code-retrieval`, `agent-core`, `mcp-client`, `ui-components`) |
| `crates/*` | Rust workspace (`security`, `filesystem`, `indexing`, `search`, `process-manager`, `git-engine`, `brexcode-core`) |
| `resources/*` | Custom `乙` emblem icons (`.svg`, `.ico`, `.png`, Inno `.bmp`), `product.json` branding overlay, `BrexCode Dark` theme, and default prompts |
| `tests/*` | Package unit tests, loopback TCP provider/security integration tests, agent eval benchmarks, and Playwright headless Chromium E2E tests |

## Development Setup

```powershell
# 1. Verify local prerequisites (Node 22/24, pnpm 12, Rust toolchain, C++ Build Tools)
pnpm check:prereqs

# 2. Install workspace packages, build TypeScript & Rust core, and run checks
pnpm install
pnpm build
cargo build --bin brexcode-core --release
pnpm typecheck
pnpm lint
pnpm test
cargo test --workspace

# 3. Launch BrexCode workbench
.\scripts\launch-code-oss.ps1
```

## Packaging Releases

```powershell
# Build Windows Setup Installer (.exe) and Portable (.zip) into release/
.\scripts\build-win-exe.ps1 -WithInstaller
.\scripts\package-release-win.ps1 -Version "0.1.0-alpha.4"
```

See [docs/BUILD_WINDOWS.md](docs/BUILD_WINDOWS.md) and [docs/BUILD_LINUX.md](docs/BUILD_LINUX.md) for platform build requirements and CI workflow details.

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
