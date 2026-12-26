# BrexCode AI — Development Roadmap

All development phases follow the Section 18 protocol: inspect -> implement -> test -> verify -> document honestly.

---

## Completed Milestones (Phases 1 – 7)

| Phase | Scope | Key Deliverables | Status |
| --- | --- | --- | --- |
| **Phase 1 — Foundation** | Monorepo, licensing, Code OSS fork, DB migrations, auth, CI | `upstream/code-oss` (`1.112.0`), `docs/code-oss-licensing.md`, `.github/workflows/ci.yml`, `scripts/lint.mjs`, SQLite `0001..0003`, Bearer auth | **Verified** |
| **Phase 2 — IDE Core** | Branding, dark theme, Secondary Side Bar, diff review, docs | `resources/branding/product.json`, `BrexCode Dark`, `apps/brexcode-extension` (`secondarySidebar`, Copilot hidden), `docs/BUILD_{WINDOWS,LINUX}.md`, architecture docs | **Verified** |
| **Phase 3 — AI Infrastructure** | Local + Cloud providers, retries, OS credentials, rich chat UI | `LM Studio`, `Ollama`, `OpenAI`, `Anthropic`, `Gemini`, `OsSecureCredentialStore` (Windows DPAPI + Linux `secret-tool`), `MarkdownMessage`, `ModelSettingsPanel`, `ConversationDrawer`, `@file` picker | **Tested / Verified** |
| **Phase 4 — Codebase Intelligence** | Tree-sitter WASM, incremental embeddings, Rust bridge | `@vscode/tree-sitter-wasm` AST chunking, `embedding_metadata` invalidation, dependency-aware `HybridRetriever`, token-budget `ContextBuilder`, `brexcode-core.exe` | **Tested / Verified** |
| **Phase 5 — Autonomous Agent** | Multi-role loop, diagnostics, snapshots, reliability guards | `get_diagnostics` (VS Code + `tsc` + `cargo check`), `.brexcoderules`, pre-edit SQLite `patch_snapshots` rollback, loop/repeated-failure detection, verification status tracking | **Tested** |
| **Phase 6 — Advanced Features** | Autocomplete, Git intelligence, MCP, parallel subagents | `POST /autocomplete` + `InlineCompletionItemProvider`, `/git/intelligence` (`explain_diff`, `commit_message`, `code_review`), stdio/HTTP JSON-RPC 2.0 `McpClientRegistry`, `AgentOrchestrator.runParallel` | **Tested** |
| **Phase 7 — Production & QA** | Security, evals, Playwright E2E, Windows/Linux packaging | Loopback TCP provider & security tests, runnable `tests/agent-evals`, Playwright Chrome E2E, `.github/workflows/release.yml`, standalone `upstream/VSCode-win32-x64/BrexCode.exe` built & screenshotted | **Verified** (Windows portable) / **Configured** (CI installers & Linux) |

---

## Remaining External / Environment-Dependent Items

- **Live cloud / local LLM API smoke checks**: Requires live `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or locally running LM Studio / Ollama servers (tested with real loopback TCP mock HTTP servers in `tests/integration`).
- **Windows Inno Setup installer (`Setup.exe`) & Spectre release signing**: Requires `iscc.exe` and VS MSVC Spectre-mitigated libraries installed under Administrator elevation.
- **Linux release packages (`.deb`, `.rpm`, AppImage)**: Defined in `.github/workflows/release.yml` (`ubuntu-24.04`) and `docs/BUILD_LINUX.md` for native Linux execution.
