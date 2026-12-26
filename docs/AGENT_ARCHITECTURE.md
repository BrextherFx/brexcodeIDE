# BrexCode Agent Architecture

## Interaction Modes

1. **Ask Mode**: Read-only codebase Q&A, architecture explanation, and diagnostic analysis. Write/command tools are never auto-applied.
2. **Edit Mode**: Scoped code generation producing inspectable diffs (`ProposedPatch`) with explicit user accept/reject before writing to disk.
3. **Agent Mode**: Autonomous multi-step execution over workspace tools, terminal verification commands, and iterative debugging.

## Orchestration Lifecycle

```text
User Request
   |
   v
[1. Context Builder]
   - Loads workspace instructions (.brexcoderules if present)
   - Wraps repo files, diagnostics, and tool outputs in <untrusted_*> boundaries
   - Allocates token budget across conversation, active editor, and hybrid retrieval
   |
   v
[2. Planner Role] -> Decomposes task & selects files/tools
   |
   v
[3. Researcher / Coder Loop] -> Executes workspace-scoped tools
   |   - Repeated identical failing tool-call detection
   |   - Strict maxIterations & maxExecutionMs guards
   |   - Interactive approval pause on risky shell commands or MCP tools
   v
[4. Debugger / Tester / Reviewer] -> Verifies via get_diagnostics & run_tests
   |
   v
Structured Patch & Verified Summary (with pre-edit snapshot ID for rollback)
```

## Tool Registry & Security Policy

Every tool is defined with an explicit JSON schema, timeout, output byte limit, workspace path verification, and permission policy (`allow`, `ask`, `deny`):

- **Allowed by default**: `read_file`, `list_files`, `search_code`, `find_symbol`, `git_diff`, `get_diagnostics`.
- **Reversible / Diff-tracked**: `write_file`, `apply_patch` (stores pre-edit snapshot in SQLite `patch_snapshots` for single-click rollback).
- **Approval-gated**: `run_command` (checked against destructive/network/package-install classifiers), `run_tests` (configurable), and third-party MCP tools.

## Reliability Rules

- Model-generated commands, repository files, and terminal outputs are always treated as **untrusted data**.
- API credentials are resolved strictly inside `apps/ai-engine` and never injected into model prompts or returned to the webview UI.
- The agent distinguishes between a **generated patch**, an **applied patch**, and a **verified patch** backed by an actual test/diagnostics run.
