# Changelog

All notable changes to BrexCode are documented in this file.

## [0.1.0-alpha.4] - 2026-12-26

### Changed
- **Full BrexCode Rebrand & VS Code Removal**: Removed remaining Code OSS / Microsoft / VS Code user-facing strings, `defaultChatAgent` GitHub Copilot hooks, Start Menu tile `Code - OSS` display strings, editor watermarks, titlebar corner icon, executable metadata (`CompanyName`/`LegalCopyright`), and Inno Setup `AppPublisher` / `VSCodeSetup` naming across `resources/branding/product.json`, `scripts/apply-branding.mjs`, `apps/brexcode-extension`, `apps/ai-sidebar-ui`, `apps/desktop`, and `upstream/code-oss` build definitions.
- **Custom 乙 (Yi / Stylized B) Brand Identity & Icon Suite**: Designed the bespoke **乙-B** Graphite emblem (`resources/icons/brexcode-logo.svg`, `brexcode-activity.svg`, `brexcode-watermark.svg`, `brexcode-banner.svg`) and generated multi-resolution Windows `.ico` (`16..256`), Start Menu `.png` tiles, Linux/server icons, README banner, and 14 Graphite Inno Setup wizard `.bmp` bitmaps (`scripts/generate-brand-assets.mjs`).
- **Windows Setup Installer & Release Pipeline**: Extended `scripts/package-release-win.ps1`, `scripts/build-win-exe.ps1`, and `.github/workflows/release.yml` to build both `BrexCode-<version>-win32-x64-Setup.exe` (Inno Setup 6) and `BrexCode-<version>-win32-x64-portable.zip` alongside refreshed `README.md` styling.

## [0.1.0-alpha.3] - 2026-12-26

### Changed
- **Unslop Graphite UI Redesign**: Applied visual restraint principles from [heydamir/unslop](https://github.com/heydamir/unslop) (CC BY 4.0) across `apps/ai-sidebar-ui`, `packages/ui-components`, and `resources/themes/brexcode-dark.json` — establishing a unified Graphite neutral palette (`#111113` canvas, `#161618` sidebar/shell, `#19191c` cards, `#222226` raised controls with hairline inset bevels, cobalt `#3b82f6` single accent), unified `lucide-react` 16px/1.5 stroke iconography, calm sentence-case copy, nested border radii (`12px -> 8px -> 4px`), single-row shortcut cards (`Ctrl+L` / `Ctrl+I`), and narrow ~300px sidebar header/composer alignment.
- **Aceternity UI Components** (`packages/ui-components/src/aceternity.tsx`, adapted from [ui.aceternity.com](https://ui.aceternity.com/)):
  - `HoverBorderGradientButton`: Interactive edge-lit submit/primary action button used for `Send`, `Save model`, and `Approve Once`.
  - `StatefulButton`: Deterministic async spinner-to-checkmark feedback button (built on `motion/react` `useAnimate`) used for `Re-index`, `Test`, `Discover`, `Save key`, and `Apply Patch`.
  - `PlaceholdersAndVanishPrompt`: Rotating placeholder prompt composer with `<canvas>` particle-dissolve animation on submit and multi-line `Enter` send / `Shift+Enter` newline handling.
- **First-Run Extension UX (`apps/brexcode-extension`)**: Automatically focuses `brexcode.aiSidebar` once on initial profile startup via `ExtensionContext.globalState` (`brexcode.didAutoOpenSidebar`) in addition to `BREXCODE_OPEN_SIDEBAR=1`.

## [0.1.0-alpha.2] - 2026-12-26

### Added
- **Phase 1 & 2 Cleanup**: Workspace linter (`scripts/lint.mjs`, `pnpm lint`), `configurationDefaults` setting `BrexCode Dark` and suppressing built-in GitHub Copilot chat UI, relocation of `BREXCODE AI` into Code OSS Secondary Side Bar (`Ctrl+L`), complete Phase 1-6 architecture documentation under `docs/`, and removal of Microsoft CDN/Copilot auth stubs during `scripts/apply-branding.mjs`.
- **Phase 3 AI Infrastructure & UI**: OS credential vault (`OsSecureCredentialStore`: Windows DPAPI over stdin + Linux `secret-tool`), HTTP `429`/`5xx` exponential retry/backoff, request timeouts, connection probes (`POST /models/test`), fallback model routing, credential status endpoint (`GET /credentials/status`), conversation lifecycle (`GET/DELETE /conversations/*`), `@file` workspace picker, Markdown code copy cards (`MarkdownMessage`), `ModelSettingsPanel`, and `ConversationDrawer`.
- **Phase 4 Codebase Intelligence & Rust Worker**: Compiled Rust CLI worker binary `crates/brexcode-core` integrated via `RustCoreClient`, real `@vscode/tree-sitter-wasm` AST symbol & import parsing across TypeScript/TSX/JS/Rust/Python/Go/CSS, cancellable `indexWorkspaceAsync` with embedding model-version tracking (`0003_sessions_and_embeddings`), dependency-aware retrieval (`HybridRetriever.retrieveAsync`), and `.brexcoderules` + token-budgeted `ContextBuilder`.
- **Phase 5 Autonomous Agent & Diagnostics**: `get_diagnostics` (`vscode.languages` + `tsc` + `cargo check`), pre-edit SQLite `patch_snapshots` creation + UI rollback button, Planner/Researcher/Coder/Debugger/Reviewer/Tester stages, loop & consecutive-failure guards, and verified patch lifecycle tracking.
- **Phase 6 Advanced Features**: Low-latency `POST /autocomplete` + VS Code `InlineCompletionItemProvider`, `POST /git/intelligence` + commands (`brexcode.explainDiff`, `brexcode.generateCommitMessage`, `brexcode.reviewChanges`), live stdio + HTTP JSON-RPC 2.0 `McpClientRegistry` wired into `ai-engine`, and bounded `AgentOrchestrator.runParallel`.
- **Phase 7 Security, Tests, Evals & Packaging**: Loopback TCP mock provider & security boundary test suite (`tests/integration`), runnable multi-task benchmark evals (`tests/agent-evals`), Playwright Chrome UI + engine E2E tests (`tests/e2e`), Windows/Linux release workflow (`.github/workflows/release.yml`), and verified standalone portable Code OSS build (`upstream/VSCode-win32-x64/BrexCode.exe`).

## [0.1.0-alpha.1] - 2026-12-26

### Added
- Initial monorepo foundation (`pnpm` + Turborepo + Cargo workspace), SQLite core schema (`0001..0002`), bearer auth in `apps/ai-engine`, initial `apps/brexcode-extension` Code OSS integration, and experimental `apps/desktop` Electron prototype.
