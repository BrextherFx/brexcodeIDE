# BrexCode AI — Incremental Roadmap & Implementation Backlog

All phases must follow the Section 18 protocol: inspect -> plan -> implement -> test -> fix -> update docs -> report observed results. No feature is marked **Verified** solely because its UI renders.

---

## Phase Overview

- **Phase 1 — Foundation**: Code OSS licensing & upstream hydration (`1.112.0`), CI/CD, governance docs, reproducible Code OSS builds (Windows + Linux), loopback auth token, DB migrations.
- **Phase 2 — IDE Core**: Code OSS workbench customization & BrexCode branding (`product.json`, icons, `BrexCode Dark` theme, default layout, built-in `brexcode-ai` extension commands/keybindings/diff review/settings).
- **Phase 3 — AI Integration**: Live provider verification (LM Studio, Ollama, OpenAI, Anthropic, Gemini), OS secure credential storage (Windows DPAPI/CredMan + Linux `libsecret`), retries/timeouts, settings UI, conversation history switcher.
- **Phase 4 — Code Intelligence**: Tree-sitter AST parsing & symbol/import graph, Rust core CLI/N-API bridge, automated embedding pipeline, background/cancellable indexer, optional `sqlite-vec` + reranking.
- **Phase 5 — AI Agent**: Planner/Researcher/Coder/Debugger/Reviewer/Tester role prompts & state machine, `get_diagnostics`, pre-edit rollback snapshots in SQLite, automated `run_tests` verification loop, token budget windowing.
- **Phase 6 — Advanced Features**: Inline AI autocomplete (FIM), full MCP stdio/HTTP JSON-RPC client, AI debugging assistant, Git diff/commit review workflow, code review mode.
- **Phase 7 — Production**: Security audit & adversarial tests (path traversal, prompt injection, command bypass, credential isolation), Playwright E2E suite, live Agent Eval harness with metrics, Windows installer + Linux `.deb`/`.rpm`/`AppImage` release pipelines.

---

## Prioritized Initial Backlog (Next Concrete Milestones)

| ID | Phase | Task | Affected Modules | Acceptance Criteria |
| --- | --- | --- | --- | --- |
| **P1-01** | Phase 1 | **Implemented/Tested** (CI pending): Aligned `scripts/setup-code-oss.sh` (`1.112.0`), added `cargo clippy` in CI, added per-session bearer auth in `ai-engine`/`brexcode-extension`/`desktop` | `scripts/`, `.github/workflows/ci.yml`, `apps/ai-engine`, `apps/desktop`, `apps/brexcode-extension` | Unauthorized requests return `401` (verified in unit test); `.sh` & `.ps1` aligned |
| **P1-02** | Phase 1 | **Tested**: Added SQLite `schema_migrations`, `runInTransaction`, `patch_snapshots` + `/patches/rollback`, and `backupTo` (`VACUUM INTO`) | `packages/database`, `apps/ai-engine` | Migration idempotency, transaction rollback, snapshot restore & backup tests pass |
| **P2-01** | Phase 2 | Add `apps/desktop` Vitest unit tests + Playwright E2E smoke test, Command Palette, Search panel, Git panel, and Settings UI | `apps/desktop`, `tests/e2e` | Settings persist to OS config path; search & Git panels work against real temp git repo; Playwright opens app & edits file |
| **P3-01** | Phase 3 | Implement OS-native credential storage bridge (`Windows Credential Manager` / `libsecret` fallback-safe) & provider retry/backoff | `packages/config`, `packages/model-providers`, `apps/desktop` | Keys saved/retrieved via OS store without touching SQLite or prompts; 429/5xx retries tested |
| **P4-01** | Phase 4 | Build Rust JSON-RPC worker CLI in `crates/` and integrate Tree-sitter AST symbol/import extraction + embedding generation | `crates/*`, `packages/codebase-indexer`, `packages/code-retrieval` | Rust binary indexes workspace & extracts TS/JS/Rust/Python AST symbols; hybrid search benchmarks measured |
| **P5-01** | Phase 5 | Add `get_diagnostics`, SQLite patch rollback snapshots, multi-role agent loop, and mandatory post-edit test verification | `packages/tool-registry`, `packages/agent-core`, `packages/database`, `tests/agent-evals` | Agent proposes -> applies -> runs tests -> fixes or rolls back; `agent-evals` executes real tasks and logs pass rate & tokens |
| **P6-01** | Phase 6 | Implement live MCP stdio/HTTP JSON-RPC transport + inline autocomplete provider | `packages/mcp-client`, `apps/extension-host`, `packages/model-providers`, `apps/desktop` | External MCP server tools execute only after per-tool approval; autocomplete cancels stale requests |
| **P7-01** | Phase 7 | Security test suite + Windows Inno Setup installer & Linux `.deb`/`.rpm`/`AppImage` build pipeline | `tests/`, `scripts/`, `.github/workflows/` | All security tests pass; reproducible Windows & Linux artifacts generated in CI |
