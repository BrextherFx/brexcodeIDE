# Building BrexCode AI on Windows

## Prerequisites

- **Windows 10 / 11 (x64)**
- **Node.js `24.x`** and **pnpm `12.x`** (`npm install -g pnpm`)
- **Rust toolchain (`cargo`, `rustc`)** via [rustup](https://rustup.rs/)
- **Visual Studio 2022 / Build Tools** with **Desktop development with C++** and Windows SDK
- **Auto-hydrated by `scripts\setup-rscode.ps1`** under `%LOCALAPPDATA%\BrexCodeTools`:
  - **Bun `1.4.5`** (runs `bootstrap-exthost.js` extension host & packaging tools)
  - **Zig `0.17.1`** (compiles `libghostty-vt` native terminal core via `libghostty-vt-sys`)
  - **jq `1.7.1`** (used by `fetch-builtin-extensions`)
- **Git for Windows** (`C:\Program Files\Git\usr\bin` for `patch`, `bash`, `du`, `tar`)
- **7-Zip** (`7z.exe` for portable ZIP packaging)
- **Inno Setup 6** (`iscc.exe` for `BrexCode-<version>-win32-x64-Setup.exe`)

Verify installed tools from the repository root:

```powershell
pnpm check:prereqs
```

## 1. Build TypeScript Packages & Rust Core Worker

```powershell
pnpm install
pnpm build
cargo build --bin brexcode-core --release
pnpm test
pnpm test:rust
```

## 2. Hydrate & Brand Native Rust + GPUI Foundation (`upstream/rscode`)

`.\scripts\setup-rscode.ps1` clones `rokartur/rscode` and VS Code `1.151.0` (`upstream/rscode/upstream`), installs VS Code dependencies, compiles built-in extensions + `@vscode/spdlog` (using `/p:SpectreMitigation=false` when Spectre libs are absent), builds `crates/brexcode-core`, runs `scripts/apply-branding.mjs` (**乙-B** icons, GPUI `letterpress.svg`, `BrexCode` product metadata, and `extensions/builtin/brexcode-ai`), pre-populates the Ghostty Zig package cache under `%LOCALAPPDATA%\zig`, fetches Open VSX built-ins, and bundles `out-exthost/bootstrap-exthost.js`:

```powershell
.\scripts\setup-rscode.ps1
```

## 3. Compile Native Desktop Binary & Package Releases

- **Portable `BrexCode-win32-x64\brexcode.exe` (+ `.zip`)**:
  ```powershell
  .\scripts\build-win-exe.ps1 -SkipSetup
  ```
- **Windows Setup Installer (`Setup.exe`) + Portable ZIP in `release\`**:
  ```powershell
  .\scripts\package-release-win.ps1 -Version "0.2.0"
  ```

## 4. Launch Native BrexCode

```powershell
.\scripts\launch-brexcode.ps1
```

This launches the native Rust + GPUI desktop app (`upstream\rscode\native\target\BrexCode-win32-x64\brexcode.exe`), which spawns the Bun `1.4.5` extension host (`bootstrap-exthost.js`) and starts the embedded `brexcode-ai` engine (`ai-engine.cjs` on `http://127.0.0.1:4389`) in the right-hand Secondary Side Bar (`Ctrl+L`).
