# BrexCode AI — Project Status & Gap Audit

Last updated: 2026-12-26

Status taxonomy (strict):
- **Planned**: Designed or requested in specification; no implementation exists yet.
- **In development**: Partial scaffold, scripts, or interface exists; core runtime behavior incomplete.
- **Implemented**: Feature code exists end-to-end, but lacks automated tests or live environment verification.
- **Tested**: Automated unit/integration tests pass (may use mocks or `:memory:` storage).
- **Verified**: Verified end-to-end against real dependencies/UI/runtime targets after final edits.

---

## 1. Development Environment Discovery (Local Windows Host)

| Component | Observed State | Notes / Risks |
| --- | --- | --- |
| **OS** | Windows (`x64`) | Non-admin user (`IsAdmin: False`); `fs.symlinkSync` returns `EPERM` |
| **Node.js** | `v24.19.0` (global), `v22.22.0` + `v26.13.0` (`fnm`) | Built-in `node:sqlite` + FTS5 verified working |
| **pnpm** | `12.29.0` | Workspace + `allowBuilds` (`esbuild`, `electron`) configured |
| **Rust** | `rustc 1.100.0` / `cargo 1.100.0` (`x86_64-pc-windows-msvc`) | All 6 crates build and pass `cargo test --workspace` |
| **Python** | `3.14.7` (`setuptools 78.1.0`) | Ready for `node-gyp` |
| **Visual Studio** | `18\BuildTools`, MSVC `14.51.36231`, WinSDK `10.0.26100.0` | **Missing** `lib\spectre` (`False`); Code OSS `preinstall.ts` checks `2022`/`2019` |
| **Inno Setup (`iscc.exe`)** | Missing from `PATH` | Needed for Windows installer `.exe` (`setup`) |
| **GitHub Remote** | `https://github.com/BrextherFx/brexcodeIDE.git` | `main` synced at commit `fd435af` |
| **Local VS Code** | `1.151.1` (`code.cmd`) | Used to smoke-launch `apps/brexcode-extension` |
| **Electron Runtime** | `electron@45.8.2` (`Node 24.24.0`) | Verified `node:sqlite` + FTS5 works inside Electron |

---

## 2. Component Status Matrix

| Area | Path(s) | Current Status | What Works Today | Verified Gaps / Missing Functionality |
| --- | --- | --- | --- | --- |
| **Monorepo & CI** | `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `Cargo.toml`, `.github/workflows/ci.yml` | **Tested** (local) / **Planned** (remote CI) | `pnpm build` (17 pkgs), `typecheck`, `test`, `cargo test` run cleanly locally | GitHub Actions runners have not yet run `.github/workflows/ci.yml` remotely; no linting/formatting gate (`eslint`/`biome`/`rustfmt`) configured |
| **Code OSS Fork Track** | `upstream/`, `scripts/setup-code-oss.*`, `scripts/prepare-code-oss-win.mjs`, `scripts/apply-branding.mjs`, `scripts/build-win-exe.ps1`, `scripts/launch-code-oss.ps1` | **Verified** (dev build & launch) / **In development** (distributable installer) | `upstream/code-oss` (`1.112.0`) hydrated, branded (`BrexCode AI`, `product.json`, icons, `brexcode-ai` built-in extension), all 15 native addons compiled, `npm run electron` + `npm run compile` passed (`0 errors`), and `BrexCode.exe` (`BrexCode AI Dev`) live-launched | Dev native compile uses `SpectreMitigation=false` fallback when `lib\spectre` is absent; `vscode-win32-x64-min` & Linux `.deb`/`.rpm`/`AppImage` packaging pending; `product.json` still inherits upstream CDN/extension stubs to scrub before release |
| **Built-in Extension & Webview** | `apps/brexcode-extension`, `apps/ai-sidebar-ui` | **Implemented** | Vite IIFE bundle + VS Code extension manifest, `BrexCode Dark` theme, `Ctrl+L`/`Ctrl+I`, `vscode.diff`, synced into `upstream/code-oss/extensions/brexcode-ai`, optional Bearer token auth | No automated extension-host tests; UI lacks settings view, conversation switcher, search UI, and motion polish |
| **Desktop Fallback (`apps/desktop`)** | `apps/desktop` | **Legacy / Experimental** (launch verified) | Standalone `release/BrexCode-win32-x64/BrexCode.exe` Electron + Monaco prototype | Demoted in favor of Code OSS primary IDE (`upstream/code-oss`); 0 Vitest/E2E tests |
| **AI Engine Server** | `apps/ai-engine` | **Tested** (mocked) | Loopback HTTP + NDJSON `/agent/run`, `/models`, `/models/discover`, `/models/register`, `/workspaces/index`, `/patches/apply`, `/patches/rollback`, constant-time Bearer token auth (`BREXCODE_ENGINE_TOKEN`) | No SSE/WebSocket push for background indexing progress; `ai-sidebar-ui` standalone browser preview assumes unauthenticated engine unless token passed |
| **Model Providers** | `packages/model-providers` | **Tested** (mocked) | Streaming + tool calling for OpenAI-compatible/LM Studio, Ollama, Anthropic, Gemini; `ModelManager` role routing & `localOnlyMode` | No live integration test run against real LM Studio/Ollama/Cloud APIs; no retry/backoff on transient HTTP 429/5xx; no autocomplete/FIM API; no OS keychain integration |
| **Config & Credentials** | `packages/config` | **Tested** | Windows/Linux XDG paths, `.gitignore` + `.brexcodeignore` + secret patterns, `env:` & volatile secret resolver | No Windows Credential Manager / Linux `libsecret` secure credential backend; settings persistence file read/write UI not wired |
| **SQLite Persistence** | `packages/database` | **Tested** (`:memory:` & temp backup) | All 10 tables + `code_chunks_fts` (FTS5) + cosine vector search + `schema_migrations`, `runInTransaction`, `patch_snapshots`, and `backupTo` (`VACUUM INTO`) | Restore helper requires CLI/UI surface |
| **Agent Orchestrator** | `packages/agent-core` | **Tested** (mocked) | Context builder with `<untrusted_*>` delimiters, Ask/Edit/Agent tool loop, approval pause event | No explicit Planner/Researcher/Coder/Debugger/Reviewer/Tester sub-phases; no automatic verification loop (`run_tests` -> diagnose -> fix); no token-budget trimming of history/context |
| **Tool Registry** | `packages/tool-registry` | **Tested** | 9 tools (`read_file`, `write_file`, `apply_patch`, `list_files`, `search_code`, `find_symbol`, `git_diff`, `run_tests`, `run_command`), path canonicalization, secret blocking, shell risk classifier, audit hook | `get_diagnostics` listed in config policies but missing from `BUILTIN_TOOLS`; `apply_patch` uses exact substring replace (no line-hunk/fuzzy patch); no rollback snapshot creation before disk write |
| **Codebase Indexer & Retrieval** | `packages/codebase-indexer`, `packages/code-retrieval` | **Tested** (basic) | Incremental SHA-256 scan, deletion cleanup, regex symbol chunking, FTS5 + symbol + cosine + active-file ranking | No real Tree-sitter AST parsing or import/dependency graph; no background worker/cancellation; embeddings are not yet generated/stored automatically during indexing; no `sqlite-vec` or reranker |
| **Rust Core Crates** | `crates/filesystem`, `indexing`, `search`, `process-manager`, `git-engine`, `security` | **Tested** (Rust unit tests only) | All 6 crates compile and pass 1 unit test each | Not bridged to TypeScript runtime (`ai-engine` / `tool-registry` currently execute pure JS/Node versions); no Tree-sitter/ripgrep/git2 crates yet |
| **MCP Integration** | `packages/mcp-client`, `apps/extension-host` | **In development** (scaffold) | Server config map and per-tool `ask` permission defaults | No live stdio/HTTP JSON-RPC MCP client transport, tool invocation, timeout, or disconnect handling; no unit tests |
| **Test Suites** | `tests/integration`, `tests/agent-evals` | **In development** | 1 mocked integration test; 6-task eval catalog metadata check | Missing `tests/unit` & `tests/e2e` (Playwright); `tests/agent-evals` does not execute live/scripted tasks against a benchmark repo or measure pass rate/tokens/latency |
