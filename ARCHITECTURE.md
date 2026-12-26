# BrexCode AI — Technical Architecture

## 1. Architectural Strategy & Delivery Tracks

BrexCode AI uses **Visual Studio Code OSS (`upstream/code-oss`)** as the primary desktop IDE foundation (editor, workbench, file explorer, integrated terminal, debugging, Git, LSP, and extension host), paired with decoupled **TypeScript AI orchestration**, **SQLite persistence**, and **Rust native services**:

1. **Primary IDE Foundation — Upstream Code OSS Fork (`upstream/code-oss`)**:
   - Maintained outside `apps/` and `packages/` and synchronized from tagged `microsoft/vscode` releases (`1.112.0`).
   - Branded via `resources/branding/product.json`, `resources/themes/brexcode-dark.json`, and `resources/icons/*` (`scripts/apply-branding.mjs`), pointing `extensionsGallery` to OpenVSX.
   - Hosts BrexCode's React + Tailwind AI sidebar (`apps/ai-sidebar-ui`) inside the built-in extension `apps/brexcode-extension`, communicating via VS Code Webview `postMessage` -> extension host -> `apps/ai-engine` loopback RPC.
2. **Legacy / Experimental Standalone Fallback (`apps/desktop`)**:
   - Retained only as an experimental Electron shell (`BrexCode.exe` prototype) for environments where MSVC Spectre libraries are not yet installed. No duplicate editor/explorer/terminal features will be built in `apps/desktop`; all Phase 2+ IDE work targets **Code OSS + `apps/brexcode-extension`**.

## 2. Six-Layer System Design

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Layer A — Desktop Surface                                               │
│  • Code OSS Workbench + apps/brexcode-extension + apps/ai-sidebar-ui    │
│  • OR apps/desktop (Electron main/preload + React/Tailwind/Monaco IDE)  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ IPC / Webview postMessage -> Loopback HTTP
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Layer B — AI Orchestration (apps/ai-engine + packages/agent-core)       │
│  • Conversations, context builder, Ask/Edit/Agent loop, cancellation    │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer C — Code Intelligence & Rust Services                             │
│  • packages/codebase-indexer + packages/code-retrieval                  │
│  • Planned FFI/JSON-stdio bridge -> crates/{filesystem,indexing,search} │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer D — Model Integration (packages/model-providers)                  │
│  • ModelManager + streaming/tool adapters: LM Studio, Ollama, OpenAI,   │
│    Anthropic, Google Gemini, OpenAI-compatible + local-only guard       │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer E — Tool & MCP Execution (packages/tool-registry, mcp-client)     │
│  • Schema validation, workspace confinement, command classifier,        │
│    approval gates, audit logging, MCP per-tool permission gate          │
├─────────────────────────────────────────────────────────────────────────┤
│ Layer F — Persistence & Secrets (packages/database, packages/config)    │
│  • SQLite (node:sqlite) + FTS5 + vector BLOBs in OS-standard app dirs   │
│  • Opaque credentialRef -> env / planned OS keychain (DPAPI/libsecret)  │
└─────────────────────────────────────────────────────────────────────────┘
```

## 3. Monorepo Dependency Map

- `packages/shared-types` *(leaf)*
- `packages/config` -> `shared-types`
- `packages/database` -> `shared-types`
- `packages/mcp-client` -> `shared-types`
- `packages/ui-components` -> `shared-types`
- `packages/model-providers` -> `config`, `shared-types`
- `packages/tool-registry` -> `config`, `shared-types`
- `packages/codebase-indexer` -> `config`, `database`, `shared-types`
- `packages/code-retrieval` -> `database`, `shared-types`
- `packages/agent-core` -> `code-retrieval`, `database`, `model-providers`, `shared-types`, `tool-registry`
- `apps/ai-engine` -> `agent-core`, `code-retrieval`, `codebase-indexer`, `config`, `database`, `model-providers`, `shared-types`, `tool-registry`
- `apps/extension-host` -> `mcp-client`, `shared-types`
- `apps/ai-sidebar-ui` -> `shared-types`, `ui-components`
- `apps/brexcode-extension` -> `shared-types` (+ `ai-sidebar-ui` build asset sync)
- `apps/desktop` -> `ai-engine`, `config`, `shared-types`, `tool-registry`, `ui-components`
- `crates/*` -> `security` <- `filesystem`, `process-manager`; `filesystem` <- `indexing`, `search`, `git-engine`

## 4. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Code OSS Windows native build requires MSVC Spectre libs & VS 2022/2019 detection** | Blocks compiling `upstream/code-oss` on hosts with VS 18 (`2026`) BuildTools without Spectre libs | Document prereq in `scripts/build-win-exe.ps1`; keep `apps/desktop` build independent; test Code OSS compilation in CI matrix or Spectre-enabled host |
| **Windows non-admin symlink restriction (`EPERM`)** | Breaks packaging tools (e.g., `electron-builder` `winCodeSign` macOS archive extraction) | Use `@electron/packager` on staged bundled output (zero symlinks) + Inno Setup for Windows installers |
| **Rust <-> TypeScript divergence** | `crates/*` and TS `tool-registry`/`codebase-indexer` currently duplicate logic | Introduce a single typed JSON-RPC stdio / N-API bridge from `crates/*` so TS delegates heavy FS/indexing/search/git work to Rust |
| **Unauthenticated loopback HTTP (`127.0.0.1:4389`)** | Local processes could hit `ai-engine` endpoints on shared machines | Add per-launch bearer session token passed via Electron preload / extension environment |
| **Regex-only chunking & no automated verification loop** | Reduced retrieval precision and unverified agent patches | Integrate Tree-sitter WASM/Rust grammars, automated embedding worker, LSP `get_diagnostics`, and post-edit `run_tests` verification |
