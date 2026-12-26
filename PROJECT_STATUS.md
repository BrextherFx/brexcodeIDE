# BrexCode AI — Project Status & Audit

Last updated: 2026-12-26

Status taxonomy (strict):
- **Planned**: Designed or requested in specification; no implementation exists yet.
- **In development**: Partial scaffold, scripts, or interface exists; core runtime behavior incomplete.
- **Implemented**: Feature code exists end-to-end, lacks automated tests or live environment verification.
- **Tested**: Automated unit/integration/E2E tests pass (uses loopback HTTP mock servers or `:memory:` storage where external services/APIs are offline).
- **Verified**: Verified end-to-end against compiled desktop/CLI runtime targets or browser DOM after final edits.

---

## 1. Local Build Environment (Windows x64)

| Component | Observed State | Notes |
| --- | --- | --- |
| **OS** | Windows (`x64`) | Non-admin user (`IsAdmin: False`); symlink-heavy bundlers hit `EPERM` |
| **Node.js** | `v24.19.0` (global), `v22.22.0` (`fnm` for Code OSS) | Native `node:sqlite` + FTS5 verified |
| **pnpm** | `12.29.0` | Workspace (`18` packages) + lockfile configured |
| **Rust** | `rustc 1.100.0` / `cargo 1.100.0` (`x86_64-pc-windows-msvc`) | All 7 crates (`crates/*`) pass `clippy` + `cargo test`; `brexcode-core.exe` release binary built |
| **Visual Studio** | `18\BuildTools`, MSVC `14.51.36231`, WinSDK `10.0.26100.0` | Missing `lib\spectre`; local Code OSS native addons compiled with `/p:SpectreMitigation=false` |
| **Inno Setup (`iscc.exe`)** | Not installed on `PATH` | Setup installer `.exe` skipped locally; portable Code OSS `.exe` (`VSCode-win32-x64`) succeeded |
| **Linux Packaging** | Not native on Windows host | Configured in `.github/workflows/release.yml` (`ubuntu-24.04`: portable, `.deb`, `.rpm`) and `docs/BUILD_LINUX.md` |
| **GitHub Remote** | `https://github.com/BrextherFx/brexcodeIDE.git` | `main` branch |

---

## 2. Component Status Matrix

| Area | Path(s) | Current Status | Verified Behavior & Known Limitations |
| --- | --- | --- | --- |
| **Monorepo, Linting & CI/CD** | `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `Cargo.toml`, `scripts/lint.mjs`, `.github/workflows/{ci,release}.yml` | **Verified** (local) / **Configured** (GitHub Actions) | `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` pass cleanly locally; remote GitHub Actions runners execute CI/release builds |
| **Code OSS Portable IDE** | `upstream/code-oss` (`1.112.0`), `upstream/VSCode-win32-x64/BrexCode.exe`, `scripts/apply-branding.mjs`, `scripts/prepare-code-oss-win.mjs`, `scripts/package-release-win.ps1` | **Verified** (Windows Setup `.exe` + Portable `.zip`) | Standalone `upstream/VSCode-win32-x64/BrexCode.exe` and Inno Setup 6 `BrexCode-*-win32-x64-Setup.exe` + `BrexCode-*-win32-x64-portable.zip` built cleanly with custom `乙-B` icon/tiles/wizard BMPs, `BrexCode` EXE/installer publisher metadata, titlebar app icon, empty-editor watermark, Copilot chat removed, and `BrexCode` naming everywhere. Linux `.deb`/`.rpm`/tarball packaging targets Ubuntu runner in `.github/workflows/release.yml` |
| **Built-in Extension & Webview UI** | `apps/brexcode-extension`, `apps/ai-sidebar-ui`, `packages/ui-components` | **Verified** | React 19 / Tailwind CSS v4 IIFE webview with Graphite Unslop design tokens (`#111113`/`#161618`/`#19191c`/`#222226`), Lucide icons, Aceternity `HoverBorderGradientButton`, `StatefulButton`, and `PlaceholdersAndVanishPrompt`, Ask/Edit/Agent modes, Markdown/code-copy blocks, `@file` multi-file attachments, Conversation Drawer, Model & Credential Manager, first-run `globalState` auto-focus, `InlineCompletionItemProvider`, `vscode.diff`, rollback, workspace diagnostics, and Git Intelligence commands |
| **AI Engine Server** | `apps/ai-engine` | **Tested** (loopback HTTP + Vitest) | Loopback server (`127.0.0.1:4389`) with constant-time Bearer auth (`BREXCODE_ENGINE_TOKEN`), `/health`, `/models/*`, `/credentials/*`, `/workspaces/{index,files,usage}`, `/conversations/*`, `/agent/run`, `/patches/{apply,rollback}`, `/autocomplete`, `/git/intelligence`, `/mcp/*` |
| **Model Providers & Credentials** | `packages/model-providers`, `packages/config` | **Tested** (Windows DPAPI live + loopback HTTP mock LLM servers) | Retries (`429`/`5xx`), timeouts, capabilities metadata, per-role routing (`chat`, `coding`, `agent`, `autocomplete`, `embeddings`, `code_review`), fallback routing, local-only enforcement, and OS credential encryption (real Windows DPAPI tested; Linux `libsecret` / `secret-tool` wrapper tested via adapter) |
| **SQLite Database** | `packages/database` | **Tested** | Migrations `0001`–`0003` (`workspaces`, `conversations`, `messages`, `agent_runs`, `tool_calls`, `model_configs`, `file_index`, `code_chunks`, `code_chunks_fts`, `embeddings`, `patch_snapshots`, `agent_sessions`, `embedding_metadata`, `user_settings`), transactions, token usage tracking, `VACUUM INTO` backups |
| **Codebase Intelligence & Tree-sitter** | `packages/codebase-indexer`, `packages/code-retrieval` | **Tested** | Real `@vscode/tree-sitter-wasm` AST parsing (`TS/TSX/JS/Rust/Python/Go/CSS`), incremental SHA-256 index, cancellation (`AbortSignal`), embedding model version tracking & invalidation, hybrid FTS5 + symbol + dependency-import + vector retrieval |
| **Autonomous Agent & Tools** | `packages/agent-core`, `packages/tool-registry` | **Tested** | `10` built-in tools (`read_file`, `write_file`, `apply_patch`, `list_files`, `search_code`, `find_symbol`, `git_diff`, `get_diagnostics`, `run_tests`, `run_command`), `.brexcoderules`, token-budgeted context builder, multi-role stages, loop/failure detection, pre-edit SQLite snapshots, mandatory post-edit verification status, and bounded `runParallel` subagents |
| **Rust Core Engine** | `crates/{security,filesystem,indexing,search,process-manager,git-engine,brexcode-core}` | **Verified** | Release CLI binary `target/release/brexcode-core.exe` built with `0` clippy warnings and integrated into `ToolRegistry` (`RustCoreClient`) and `CodebaseIndexer` |
| **MCP Client** | `packages/mcp-client`, `apps/extension-host` | **Tested** (live child-process stdio + mock HTTP) | JSON-RPC 2.0 stdio and HTTP transports, `tools/list` schema registration, default `ask` permission enforcement, execution logging, timeout & disconnect cleanup |
| **Integration, Evals & Playwright E2E** | `tests/integration`, `tests/agent-evals`, `tests/e2e` | **Tested** & **Verified** | Real TCP loopback provider tests, traversal/injection/credential security tests, runnable scripted multi-file benchmark tasks, and Playwright headless Chrome E2E workflow against live `apps/ai-sidebar-ui` + `apps/ai-engine` |
| **Desktop Fallback** | `apps/desktop` | **Legacy / Experimental** | Standalone Electron + Monaco prototype packaged to `release/BrexCode-win32-x64/BrexCode.exe`; retained only as lightweight fallback |
