# BrexCode AI — Master Engineering Build Specification

Use this specification when implementing or extending any module in the BrexCode repository:

1. **Workspace Boundaries**
   - Keep `upstream/code-oss` cleanly isolated from `apps/`, `packages/`, and `crates/`.
   - Never let `apps/ai-sidebar-ui` React components call Node `fs`, `child_process`, or SQLite directly; route all actions through `apps/brexcode-extension` -> `apps/ai-engine`.
2. **Database & Credentials**
   - Persist local workspaces, conversations, messages, agent runs, tool calls, model configs, file index, code chunks, embeddings, and user settings in SQLite (`packages/database` via `node:sqlite` + FTS5).
   - Never store plain-text API keys in SQLite; store only `credential_ref` identifiers mapped to OS secure storage.
3. **Model Provider Contract**
   - All LLM integrations (LM Studio, Ollama, OpenAI, Anthropic, Google Gemini) implement `ModelProvider` in `packages/model-providers` with streaming deltas, tool calls, context window limits, and `AbortSignal` cancellation.
4. **Tool Safety & Verification**
   - Every tool in `packages/tool-registry` enforces strict Zod/JSON input validation, workspace path canonicalization (`crates/filesystem` / `packages/tool-registry`), policy checks (`allow` | `review` | `ask` | `deny`), timeouts, and audit logs.
   - Distinguish `generated`, `applied`, and `verified` patch states; never report unverified edits as tested.
5. **Testing & Evals**
   - Every change to `packages/*`, `apps/*`, and `crates/*` must pass `pnpm typecheck`, `pnpm test`, and `cargo test --workspace`.
