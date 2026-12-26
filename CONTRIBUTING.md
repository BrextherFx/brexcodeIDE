# Contributing to BrexCode AI

## 1. Prerequisites

- Node.js `>=24.0.0` (global toolchain; built-in `node:sqlite` + FTS5) and Node `22.22.0` (`fnm`, for `upstream/code-oss`)
- pnpm `12.29.0`
- Rust toolchain (`cargo` / `rustc`)
- Git and Python 3 + `setuptools`
- OS native C++ build dependencies (see [docs/BUILD_WINDOWS.md](docs/BUILD_WINDOWS.md) and [docs/BUILD_LINUX.md](docs/BUILD_LINUX.md))

## 2. Verification Commands

Run all checks after every code modification:

```powershell
pnpm typecheck
pnpm lint
pnpm build
pnpm test
cargo clippy --workspace -- -D warnings
cargo test --workspace
```

## 3. Engineering Rules

1. Keep `apps/ai-sidebar-ui` and `apps/desktop` renderers isolated from filesystem, credential storage, and subprocess APIs.
2. Never hardcode API keys or commit `.env`, `*.db`, `release/`, or `upstream/`.
3. Maintain `PROJECT_STATUS.md`, `ROADMAP.md`, `CHANGELOG.md`, `ARCHITECTURE.md`, and `docs/*` accurately, separating **Planned**, **In development**, **Implemented**, **Tested**, and **Verified**.
4. Never mark an agent or UI feature complete without running tests after the final edit.
5. Review [docs/code-oss-licensing.md](docs/code-oss-licensing.md) before redistributing any Code OSS-derived assets or binaries.
