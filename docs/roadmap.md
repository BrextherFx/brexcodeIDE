# BrexCode AI — 24-Week Development Roadmap

## Phases & Milestones

| Phase | Weeks | Scope | Completion Criteria (Milestone) |
| --- | --- | --- | --- |
| **1. Foundation** | 1–3 | Monorepo, Code OSS fork scripts, branding, theme, build pipeline | **M1**: Desktop IDE opens and loads projects |
| **2. IDE Core** | 4–6 | Editor, explorer, terminal, Git, settings, extension bridge | **M2**: Editing, file operations, and terminal work |
| **3. AI Integration** | 7–9 | Unified model providers (LM Studio, Ollama, OpenAI, Anthropic, Gemini), streaming chat, context, model manager | **M3**: AI chat works with local and cloud models |
| **4. Code Intelligence** | 10–13 | Rust indexer, Tree-sitter symbols, SQLite FTS5 + vector hybrid retrieval | **M4**: AI retrieves relevant repository context |
| **5. Agent System** | 14–17 | Ask/Edit/Agent state machine, tool registry, permissions, verification loop | **M5**: Agent edits multiple files and runs tests |
| **6. Advanced Features** | 18–21 | Inline autocomplete, MCP client, Git diff review, debugger integration | **M6**: Permissions, Git review, and rollback work |
| **7. Production** | 22–24 | Security audit, agent evals, Windows installer & Linux `.deb`/`.rpm`/`AppImage` | **M7**: Stable Windows and Linux builds |

## Alpha 0.1 Release Checklist

- [x] Monorepo scaffolded (`pnpm` + Turborepo + Cargo workspace)
- [x] Architecture, Code OSS licensing, and security docs initialized
- [ ] Reproducible Code OSS fork hydrated via `scripts/setup-code-oss`
- [ ] Custom BrexCode branding (`product.json`, dark theme, icons) applied to Code OSS build
- [ ] File explorer, editor, and integrated terminal verified inside branded build
- [ ] LM Studio & Ollama streaming chat + OpenAI/Anthropic/Gemini providers verified live
- [ ] Current-file context & basic repository indexing verified
- [ ] AI file editing with diff review & rollback verified
- [ ] Reproducible Windows & Linux dev/release builds
