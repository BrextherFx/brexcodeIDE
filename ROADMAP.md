# BrexCode AI — Development Roadmap

All development phases follow the Section 18 protocol: inspect -> implement -> test -> verify -> document honestly.

---

## Completed Milestones (Phases 1 – 7 + Native Rust Workbench)

| Phase | Scope | Key Deliverables | Status |
| --- | --- | --- | --- |
| **Phase 1 — Foundation** | Monorepo, licensing, native Rust/GPUI workbench, DB migrations, auth, CI | `upstream/rscode` + VS Code `1.151.0` extensions, `docs/code-oss-licensing.md`, `.github/workflows/ci.yml`, `scripts/lint.mjs`, SQLite `0001..0003`, Bearer auth | **Verified** |
| **Phase 2 — IDE Core** | Branding, dark theme, Secondary Side Bar, diff review, docs | `resources/branding/rscode-product.json`, `BrexCode Dark`, `brexcode-gpui-letterpress.svg`, **乙-B** icons, `apps/brexcode-extension`, `docs/BUILD_{WINDOWS,LINUX}.md` | **Verified** |
| **Phase 3 — AI Infrastructure** | Local + Cloud providers, retries, OS credentials, rich chat UI | `LM Studio`, `Ollama`, `OpenAI`, `Anthropic`, `Gemini`, `OsSecureCredentialStore` (Windows DPAPI + Linux `secret-tool`), `MarkdownMessage`, `ModelSettingsPanel`, `ConversationDrawer`, `@file` picker | **Tested / Verified** |
| **Phase 4 — Codebase Intelligence** | Tree-sitter WASM, incremental embeddings, Rust bridge | `@vscode/tree-sitter-wasm` AST chunking, `embedding_metadata` invalidation, dependency-aware `HybridRetriever`, token-budget `ContextBuilder`, `brexcode-core.exe` | **Tested / Verified** |
| **Phase 5 — Autonomous Agent** | Multi-role loop, diagnostics, snapshots, reliability guards | `get_diagnostics` (VS Code + `tsc` + `cargo check`), `.brexcoderules`, pre-edit SQLite `patch_snapshots` rollback, loop/repeated-failure detection, verification status tracking | **Tested** |
| **Phase 6 — Advanced Features** | Autocomplete, Git intelligence, MCP, parallel subagents | `POST /autocomplete` + `InlineCompletionItemProvider`, `/git/intelligence` (`explain_diff`, `commit_message`, `code_review`), stdio/HTTP JSON-RPC 2.0 `McpClientRegistry`, `AgentOrchestrator.runParallel` | **Tested** |
| **Phase 7 — Production & QA** | Security, evals, Playwright E2E, Windows/Linux native packaging | Loopback TCP provider & security tests, `tests/agent-evals`, Playwright E2E, `.github/workflows/release.yml`, native `brexcode.exe` portable ZIP + Inno Setup `.exe` built & verified | **Verified** (Windows portable + Setup) / **Configured** (Linux CI) |

---

## Remaining External / Environment-Dependent Items

- **Live cloud / local LLM API smoke checks**: Requires live `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or locally running LM Studio / Ollama servers (tested with real loopback TCP mock HTTP servers in `tests/integration`).
- **Linux native release packages (`.deb`, `.rpm`, tarball)**: Configured in `.github/workflows/release.yml` (`ubuntu-24.04`) and `docs/BUILD_LINUX.md` for Linux CI runners (cannot execute Linux packaging natively on this Windows host).
