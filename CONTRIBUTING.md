# Contributing to BrexCode AI

## 1. Prerequisites

- Node.js `>=24.0.0` (built-in `node:sqlite` + FTS5)
- pnpm `>=10.0.0` (`12.29.0` configured)
- Rust toolchain (`cargo` / `rustc`)
- Git
- For Code OSS upstream builds: Python 3, OS C++ build deps (`docs/code-oss-licensing.md`), and Node matching `upstream/code-oss/.nvmrc`

## 2. Verification Commands

Run all checks after every code modification:

```powershell
pnpm typecheck
pnpm build
pnpm test
cargo test --workspace
```

## 3. Engineering Rules

1. Preserve existing working code; avoid large unreviewed rewrites.
2. Keep `apps/desktop` and `apps/ai-sidebar-ui` renderers isolated from filesystem and subprocess APIs.
3. Never hardcode API keys or commit `.env`, `*.db`, `release/`, or `upstream/code-oss/`.
4. Maintain `PROJECT_STATUS.md`, `ROADMAP.md`, `CHANGELOG.md`, and `ARCHITECTURE.md` accurately, separating **Planned**, **In development**, **Implemented**, **Tested**, and **Verified**.
5. Never mark an agent or UI feature complete without automated verification after the final edit.
6. Review [docs/code-oss-licensing.md](docs/code-oss-licensing.md) before redistributing any Code OSS-derived assets or binaries.
