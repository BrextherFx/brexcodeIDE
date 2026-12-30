# BrexCode AI — Project Status & Audit

Last updated: 2026-12-30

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
| **OS** | Windows (`x64`) | Native DirectX 12 + WebView2 runtime host (`brexcode.exe`) |
| **Node.js & pnpm** | `v24.19.0`, `pnpm 12.29.0` | Monorepo (`18` workspace packages) |
| **Bun & Zig** | `Bun 1.4.5`, `Zig 0.17.1` | Extension host runtime (`bootstrap-exthost.js`) and `libghostty-vt` terminal build |
| **Rust** | `rustc 1.100.0` / `cargo 1.100.0` (`x86_64-pc-windows-msvc`) | Builds `crates/*` (`brexcode-core.exe`, `brexcode-agents.exe`) and `upstream/rscode/native` GPUI workbench |
| **Visual Studio** | `18\BuildTools` (`18.9.0`), WinSDK `10.0.26100.0` | Built native GPUI binary + `@vscode/spdlog` (`spdlog.node` via `/p:SpectreMitigation=false`) |
| **Inno Setup & 7-Zip** | `Inno Setup 6` (`ISCC.exe`), `7z.exe` | Builds `release/BrexCode-0.2.1-win32-x64-Setup.exe` and `release/BrexCode-0.2.1-win32-x64-portable.zip` |
| **Linux Packaging** | Configured for GitHub Actions (`ubuntu-24.04`) | Defined in `.github/workflows/release.yml` and `docs/BUILD_LINUX.md` (not run natively on Windows host) |
| **GitHub Remote** | `https://github.com/BrextherFx/brexcodeIDE.git` | `main` branch (`v0.2.1`) |

---

## 2. Component Status Matrix

| Area | Path(s) | Current Status | Verified Behavior & Known Limitations |
| --- | --- | --- | --- |
| **Monorepo, Linting & CI/CD** | `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `Cargo.toml`, `scripts/lint.mjs`, `.github/workflows/{ci,release}.yml` | **Verified** (local) / **Configured** (GitHub Actions) | `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm turbo run test --force` (`30/30`), `cargo clippy --workspace -- -D warnings`, and `cargo test --workspace` (`9/9` tests across `8` crates) pass cleanly |
| **Standalone BrexCode Agents Window** | `crates/brexcode-agents`, `BrexCode-win32-x64/brexcode-agents.exe`, `apps/ai-sidebar-ui`, `apps/brexcode-extension/src/extension.ts`, `scripts/apply-branding.mjs` | **Verified** (Windows live desktop + Agent-first launch + Inno shortcuts) | Maximized native Win32 + WebView2 `BrexCode Agents` desktop app (default launch target for `brexcode.exe`, Setup installer `[Run]`, Start Menu/Desktop shortcuts, and `launch-brexcode.ps1`) redesigned with Aceternity UI (`DotBackground`, `Spotlight`, `BackgroundBeams`), `transitions.dev` search/command-line skeletons (`SearchSkeletonRows`, `CommandLineSkeleton`, `SearchClearInput`), and `Ctrl+K` `CommandSearchPalette`; clicking `IDE`, `Files (IDE)`, `Terminal`, or `Open IDE` opens `brexcode.exe` (`BREXCODE_IDE_MODE=1`) in a separate IDE window sharing the engine URL/token and SQLite session store |
| **Native Rust + GPUI Desktop IDE** | `upstream/rscode`, `upstream/rscode/native/target/BrexCode-win32-x64/brexcode.exe`, `scripts/{setup-rscode.*,apply-branding.mjs,build-win-exe.ps1,package-release-win.ps1}` | **Verified** (Windows Setup `.exe` + Portable `.zip`) | Compiled native Rust + GPUI binary (`1.151.0.1`) with custom **乙-B** `.ico`/`.png`/GPUI `letterpress.svg`, `BrexCode` PE `VersionInfo`, Inno Setup installer, Bun `1.4.5` extension host with `@vscode/spdlog`, Edge WebView2 `BrexCode` sidebar, live `crates/security/src/lib.rs` syntax editor, and `http://127.0.0.1:4389/health` OK. Upstream Rust unit suites: `config` `165/165`, `diff` `18/18`, `files` `113/113`, `search` `66/66`, `storage` `56/56`, `textmate` `23/23`, `app` branding/updater subset `21/21` (`update::tests`, `app_icon::tests`, `dialogs::tests::about_details`), `exthost` `186/187` (`targz::tests::keeps_a_link_inside_the_package` failed with `os error 1314` due to Windows non-admin symlink privilege) |
| **Built-in Extension & Webview UI** | `apps/brexcode-extension`, `apps/ai-sidebar-ui`, `packages/ui-components` | **Verified** | Modular Cline-inspired UI (`TaskHeader`, collapsible `ToolStepRow`, docked `AutoApproveBar`, `WelcomeCard`, `@file` & `/` command composer, full-window `AgentStudioView` with `[ Agent | IDE ]` bidirectional switching, rAF-batched streaming + memoized timeline) built with React 19, Tailwind CSS v4, Graphite Unslop tokens, and Aceternity UI controls running live inside native GPUI WebView2 (`BrexCodeWebviewHost`) |
| **AI Engine Server** | `apps/ai-engine` | **Verified** | Runs natively under Bun `1.4.5` (`node:sqlite` + FTS5) as spawned `ai-engine.cjs` sidecar on `127.0.0.1:4389` with Bearer auth (`401` enforced on protected routes) |
| **Model Providers & Credentials** | `packages/model-providers`, `packages/config` | **Tested** (Windows DPAPI live + loopback HTTP mock LLM servers) | Retries (`429`/`5xx`), timeouts, capabilities metadata, per-role routing, fallback routing, local-only enforcement, and OS credential encryption |
| **SQLite Database** | `packages/database` | **Tested** | Migrations `0001`–`0003`, transactions, token usage tracking, `VACUUM INTO` backups |
| **Codebase Intelligence & Tree-sitter** | `packages/codebase-indexer`, `packages/code-retrieval` | **Tested** | `@vscode/tree-sitter-wasm` AST parsing, incremental SHA-256 index, cancellation, hybrid FTS5 + symbol + import-graph + vector retrieval |
| **Autonomous Agent & Tools** | `packages/agent-core`, `packages/tool-registry` | **Tested** | `10` built-in tools, `.brexcoderules`, token-budgeted context builder, loop/failure guards, pre-edit SQLite `patch_snapshots`, and bounded `runParallel` subagents |
| **Rust Core & Native Services** | `crates/{security,filesystem,indexing,search,process-manager,git-engine,brexcode-core,brexcode-agents}` | **Verified** | Release binaries `target/release/brexcode-core.exe` and `target/release/brexcode-agents.exe` built and bundled (`brexcode-agents.exe` packaged at app root and in `extensions/brexcode-ai/media/bin/`) |
| **MCP Client** | `packages/mcp-client`, `apps/extension-host` | **Tested** | JSON-RPC 2.0 stdio and HTTP transports, `tools/list` schema registration, default `ask` permission enforcement |
| **Integration, Evals & Playwright E2E** | `tests/integration`, `tests/agent-evals`, `tests/e2e` | **Verified** | Loopback TCP provider tests, security boundary tests, multi-file eval benchmarks, and Playwright headless Chromium E2E test (`tests/e2e`) passing |
