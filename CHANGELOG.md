# Changelog

All notable changes to BrexCode are documented in this file.

## [0.2.2] - 2026-12-31

### Changed
- **Minimalist BrexCode Agents Desktop Shell & Composer**:
  - Redesigned `AgentStudioView` around a calm `#0e0e0e` left session rail (`New session`, `Search`, `Saved`, workspace filter, and sticky bottom `Models` + settings controls) paired with a framed `#111111` rounded inset workspace card and subtle Aceternity `DotBackground`.
  - Simplified the launcher to pure `乙` badge, workspace-aware `"What should we work on?"` headline without extra clutter text, workspace selector pill, unified `#1f1f1f` `16px`-radius `PromptComposer` (`+` context menu, `Ask`/`Edit`/`Agent` mode picker, model switcher, `Manual`/`Auto` approval toggle, and circular `Send` button), and four quick launcher actions (`Terminal`, `Files`, `Git Diff`, `Open IDE`).
  - Synchronized native Win32/WebView2 canvas background (`#0e0e0e`) in `crates/brexcode-agents/src/win_app.rs` and refined `CommandSearchPalette` and `ChatTimeline` dark matte tokens (`#111111` / `#181818` / `#1f1f1f`).

## [0.2.1] - 2026-12-30

### Added
- **Standalone Native BrexCode Agents Window & Agent-First Entrypoint (`crates/brexcode-agents`, `brexcode-agents.exe`, `scripts/apply-branding.mjs`)**:
  - Dedicated maximized native Win32 + WebView2 desktop executable opening the full-screen `BrexCode Agents` interface (dark DWM caption bar, custom `乙-B` icon, native `IFileOpenDialog` workspace folder & `.gguf` pickers, hidden `bun.exe` AI Engine sidecar, and Inno Setup `BrexCode Agents` primary launch/shortcuts).
  - Configured Agent-first startup across `brexcode.exe` (`main.rs` redirects desktop/folder launches to sibling `brexcode-agents` unless `--ide`, `BREXCODE_IDE_MODE=1`, file args, or CLI flags are given), Inno Setup (`[Run]`, Start Menu `BrexCode`, Desktop `BrexCode` -> `brexcode-agents.exe`; Start Menu `BrexCode IDE` -> `brexcode.exe --ide`), and `scripts/launch-brexcode.ps1` (`-Ide` flag for direct IDE launch).
  - Added dual-window `[ Agent | IDE ]` switching (`switch_to_ide` -> `brexcode.exe` spawned with `BREXCODE_IDE_MODE=1`, shared `BREXCODE_ENGINE_URL`, Bearer `BREXCODE_ENGINE_TOKEN`, active conversation ID, and `BREXCODE_OPEN_SIDEBAR=1` / `BREXCODE_OPEN_TERMINAL=1`). Updated `apps/brexcode-extension` `brexcode.openAgentStudio` to launch standalone `brexcode-agents.exe`.
- **Agents UI Redesign with Aceternity UI Backgrounds & `transitions.dev` Skeletons (`packages/ui-components`, `apps/ai-sidebar-ui`)**:
  - Added Aceternity UI (`ui.aceternity.com`) atmospheric canvas primitives (`DotBackground`, `Spotlight`, `BackgroundBeams`) behind `AgentStudioView`, refined optical typography & nested radii tokens (`aiforui.dev`, `tasteskill.dev`, `interfaces.dev`), and `transitions.dev`-inspired skeleton/dissolve components (`SearchSkeletonRows`, `CommandLineSkeleton`, `SearchClearInput`) across the `Ctrl+K` `CommandSearchPalette`, session search rail, `@file` picker, and active status indicator.
  - Fixed Turbo build cache staleness by always running `sync-assets.mjs` after `pnpm build` inside `scripts/build-win-exe.ps1`.

### Changed
- **Cline-Inspired Modular Sidebar UI (`packages/ui-components`, `apps/ai-sidebar-ui`)**: Redesigned the BrexCode AI sidebar after `cline/cline`'s agentic ergonomics while keeping every existing BrexCode workflow intact:
  - Added collapsible `TaskHeader` displaying active prompt summary, task status pill, tool/patch counts, and live token/context usage meter.
  - Added collapsible `ToolStepRow` timeline cards pairing `tool_start` and `tool_result` with argument/output inspection, duration, and status indicators.
  - Added docked `AutoApproveBar` above the composer with granular toggles (`Read & search`, `Auto-apply edits`, `Safe commands`, `MCP tools`) mapped cleanly through `autoApproveToToolPolicies` (`apps/ai-engine` + `apps/brexcode-extension` enforce workspace & destructive-command guards).
  - Added `WelcomeCard` with quick-start actions, `@file` & `/` slash command menus in `PromptComposer`, and a compact Cline-style bottom `ModeSwitcher` + `ModelSelector` strip.
  - Added full-window **Agent Studio Tab** (`AgentStudioView.tsx`, `brexcode.openAgentStudio`, `brexcode.switchToIde`, `Ctrl+Shift+L`) with collapsible sessions rail, centered workspace composer, quick IDE/Files/Terminal launchers, `[ Agent | IDE ]` view switcher, and bidirectional session synchronization with the IDE sidebar via SQLite.
  - Added **Local Model Server & Settings Center** (`SettingsCenterPanel.tsx`, `/system/metrics`, `/settings/local-runtime`, `brexcode.openModelSettingsTab`) for both Agent Studio and Code IDE, featuring live CPU/RAM/GPU telemetry bars, Connect endpoint/key copy & reveal, local/cloud model catalog with GGUF picker, and persistent runtime controls.
- **Streaming & Rendering Optimization**: Decomposed monolithic `App.tsx` into `useBrexcodeController`, `HeaderBar`, `ChatTimeline`, and `PromptComposer`; added `requestAnimationFrame` delta batching and `React.memo` timeline rows so historical messages and markdown blocks do not re-render per token.
- **Live Usage Telemetry (`packages/shared-types`, `packages/agent-core`)**: Streamed additive `usage` `AgentEvent` updates during multi-turn runs for real-time context metering.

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
