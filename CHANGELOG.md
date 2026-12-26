# Changelog

All notable changes to BrexCode AI are documented in this file.

## [Unreleased]

### Added
- Root governance and architecture documentation: `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md` (technical discovery and baseline audit against the Master Development Prompt).
- Phase 1 hardening (`P1-01`, `P1-02`): SQLite `schema_migrations`, `runInTransaction`, `patch_snapshots` + `/patches/rollback`, `backupTo` (`VACUUM INTO`), constant-time Bearer token auth on `apps/ai-engine` wired into `apps/brexcode-extension` and `apps/desktop`, `cargo clippy` check in CI, and tag `1.112.0` alignment in `scripts/setup-code-oss.sh`.
- Primary Code OSS IDE integration: hydrated and branded `upstream/code-oss` (`1.112.0`), added `scripts/prepare-code-oss-win.mjs` (VS 2026 / `node-gyp@13.2.0` native addon build pipeline) and `scripts/launch-code-oss.ps1`, compiled `upstream/code-oss` with `0 errors`, and launched `upstream/code-oss/.build/electron/BrexCode.exe` (`BrexCode AI Dev`).

## [0.1.0-alpha.1] - 2026-12-26

### Added
- Monorepo foundation (`pnpm` + Turborepo + Cargo workspace) and GitHub Actions CI skeleton (`cebd095`).
- Core TypeScript packages: `shared-types`, `config`, `database` (SQLite via `node:sqlite` + FTS5 + cosine vector store), `model-providers` (LM Studio, Ollama, OpenAI, Anthropic, Gemini), `tool-registry`, `codebase-indexer`, `code-retrieval`, `agent-core`, `mcp-client`, `ui-components`.
- Six Rust crates: `security`, `filesystem`, `indexing`, `search`, `process-manager`, `git-engine`.
- AI orchestration server (`apps/ai-engine`), built-in Code OSS extension (`apps/brexcode-extension`), React/Tailwind sidebar webview (`apps/ai-sidebar-ui`), and Code OSS setup/branding/packaging scripts (`6879c50`).
- Standalone Electron desktop IDE (`apps/desktop`) with Monaco Editor, workspace explorer, guarded terminal, embedded AI engine, and Windows `@electron/packager` build (`release/BrexCode-win32-x64/BrexCode.exe`) (`fd435af`).
