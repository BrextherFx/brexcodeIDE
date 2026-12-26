# Changelog

All notable changes to BrexCode are documented in this file.

## [0.2.0] - 2026-12-27

### Changed
- **Native Rust + GPUI Desktop Foundation (`upstream/rscode`)**: Replaced the Electron `upstream/code-oss` shell with [`rokartur/rscode`](https://github.com/rokartur/rscode) (native Rust + GPUI rendering, VS Code `1.151.0` extension compatibility, Bun `1.4.5` extension host, and Zig `0.17.1` `libghostty-vt` terminal emulation).
- **Hydration, Native Branding & Packaging (`scripts/`)**: Added `scripts/setup-rscode.ps1`, `scripts/setup-rscode.sh`, and `scripts/launch-brexcode.ps1`; rewrote `scripts/apply-branding.mjs`, `scripts/build-win-exe.ps1`, `scripts/package-release-win.ps1`, `scripts/check-prereqs.mjs`, and `.github/workflows/{ci,release}.yml` for native GPUI builds, PE `VersionInfo`, Inno Setup 6 (`BrexCode-0.2.0-win32-x64-Setup.exe`), portable archives (`BrexCode-0.2.0-win32-x64-portable.zip`), and Linux `.deb`/`.rpm`/tarball CI workflows.
- **Custom GPUI Letterpress Watermark & Native Extensions**: Generated pure closed-outline monochrome **乙-B** SVG (`resources/icons/brexcode-gpui-letterpress.svg`) for GPUI `letterpress.svg`, rebranded `rscode-theme` to `BrexCode Themes`, built `@vscode/spdlog` native addon cleanly for Windows, prevented workspace-trust filtering from excluding built-in extensions when running portable builds inside a repo, and compacted the narrow Secondary Side Bar header in `apps/ai-sidebar-ui` so `BrexCode` renders without ellipsis truncation.

## [0.1.0-alpha.4] - 2026-12-26

### Changed
- **Full BrexCode Rebrand & VS Code Removal**: Removed remaining Code OSS / Microsoft / VS Code user-facing strings, `defaultChatAgent` GitHub Copilot hooks, Start Menu tile `Code - OSS` display strings, editor watermarks, titlebar corner icon, executable metadata (`CompanyName`/`LegalCopyright`), and Inno Setup `AppPublisher` / `VSCodeSetup` naming across `resources/branding/product.json`, `scripts/apply-branding.mjs`, `apps/brexcode-extension`, `apps/ai-sidebar-ui`, and `apps/desktop`.
- **Custom 乙 (Yi / Stylized B) Brand Identity & Icon Suite**: Designed the bespoke **乙-B** Graphite emblem (`resources/icons/brexcode-logo.svg`, `brexcode-activity.svg`, `brexcode-watermark.svg`, `brexcode-banner.svg`) and generated multi-resolution Windows `.ico` (`16..256`), Start Menu `.png` tiles, Linux/server icons, README banner, and 14 Graphite Inno Setup wizard `.bmp` bitmaps (`scripts/generate-brand-assets.mjs`).
- **Windows Setup Installer & Release Pipeline**: Extended `scripts/package-release-win.ps1`, `scripts/build-win-exe.ps1`, and `.github/workflows/release.yml` to build Windows Setup `.exe` and portable `.zip` releases alongside updated `README.md`.

## [0.1.0-alpha.3] - 2026-12-26

### Changed
- **Unslop Graphite UI Redesign**: Applied visual restraint principles from [heydamir/unslop](https://github.com/heydamir/unslop) (CC BY 4.0) across `apps/ai-sidebar-ui`, `packages/ui-components`, and `resources/themes/brexcode-dark.json`.
- **Aceternity UI Components** (`packages/ui-components/src/aceternity.tsx`, adapted from [ui.aceternity.com](https://ui.aceternity.com/)): Added `HoverBorderGradientButton`, `StatefulButton`, and `PlaceholdersAndVanishPrompt`.
- **First-Run Extension UX (`apps/brexcode-extension`)**: Automatically focuses `brexcode.aiSidebar` once on initial profile startup via `ExtensionContext.globalState` (`brexcode.didAutoOpenSidebar`).

## [0.1.0-alpha.2] - 2026-12-26

### Added
- **Phases 1–7 Implementation**: Monorepo linting, `configurationDefaults` dark theme & Copilot suppression, OS credential vault (`OsSecureCredentialStore`: Windows DPAPI + Linux `secret-tool`), Tree-sitter WASM + SQLite FTS5 indexing, `crates/brexcode-core`, autonomous agent orchestrator + SQLite rollback snapshots, inline autocomplete & Git intelligence commands, stdio/HTTP MCP client, loopback TCP integration tests, agent eval benchmarks, and Playwright E2E tests.

## [0.1.0-alpha.1] - 2026-12-26

### Added
- Initial monorepo foundation (`pnpm` + Turborepo + Cargo workspace), SQLite core schema (`0001..0002`), bearer auth in `apps/ai-engine`, initial `apps/brexcode-extension`, and experimental `apps/desktop` Electron prototype.
