# Changelog

All notable changes to BrexCode AI are documented in this file.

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
