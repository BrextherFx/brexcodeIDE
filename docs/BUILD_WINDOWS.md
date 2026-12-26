# Building BrexCode AI on Windows

## Prerequisites

- **Windows 10 / 11 (x64)**
- **Node.js `22.22.0`** (matches `upstream/code-oss/.npmrc` and `.nvmrc`; use `fnm` or `nvm-windows`)
- **pnpm `12.x`** (`npm install -g pnpm`)
- **Rust toolchain (`cargo`, `rustc`)** via [rustup](https://rustup.rs/)
- **Python 3.11+** with `setuptools` (`python -m pip install setuptools`)
- **Git for Windows**
- **Visual Studio 2022 or Visual Studio Build Tools** with:
  - Workload: **Desktop development with C++**
  - Individual component: **MSVC Spectre-mitigated libs (Latest)** for release/installer packaging (for local developer builds without Spectre libs, `scripts/prepare-code-oss-win.mjs` falls back to `/p:SpectreMitigation=false`)
- **Optional (Windows Setup Installer)**: [Inno Setup 6](https://jrsoftware.org/isinfo.php) (`iscc.exe` on `PATH`)

Verify installed tools from the repository root:

```powershell
pnpm check:prereqs
```

## 1. Build TypeScript Packages & Rust Crates

```powershell
pnpm install
pnpm build
pnpm build:rust
pnpm test
pnpm test:rust
```

## 2. Clone & Prepare Code OSS (`upstream/code-oss`)

1. Hydrate the pinned `microsoft/vscode` (`1.112.0`) upstream checkout:
   ```powershell
   .\scripts\setup-code-oss.ps1
   ```
2. Install JS dependencies without running legacy `node-gyp` build scripts, then compile native addons via `node-gyp@13.2.0` + MSBuild and download Electron:
   ```powershell
   Push-Location upstream\code-oss
   npm ci --ignore-scripts --maxsockets=4 --fetch-retries=8
   Pop-Location
   node scripts\prepare-code-oss-win.mjs
   ```
3. Compile Code OSS and apply BrexCode branding + extension sync:
   ```powershell
   pnpm codeoss:brand
   Push-Location upstream\code-oss
   npm run compile
   Pop-Location
   ```

## 3. Launch BrexCode (Code OSS Dev Build)

```powershell
.\scripts\launch-code-oss.ps1
```

This ensures `apps/ai-engine` is running on `http://127.0.0.1:4389` and opens `upstream/code-oss/scripts/code.bat` with the built-in `brexcode-ai` extension activated.

## 4. Packaging Portable / Installer Releases

- **Automated Code OSS Windows build script**:
  ```powershell
  .\scripts\build-win-exe.ps1
  # Optional with Inno Setup installed:
  .\scripts\build-win-exe.ps1 -WithInstaller
  ```
- **Code OSS portable archive (`VSCode-win32-x64`)**:
  ```powershell
  Push-Location upstream\code-oss
  npm run gulp vscode-win32-x64-min
  Pop-Location
  ```
- **Experimental standalone Electron prototype (`apps/desktop`)**:
  ```powershell
  pnpm package:win
  ```
  Produces `release/BrexCode-win32-x64/BrexCode.exe`.

## Known Windows Constraints

- Non-administrator Windows shells without Developer Mode enabled hit `EPERM` on directory symlinks (`fs.symlinkSync`); packaging avoids symlink-heavy bundlers.
- Official release installer `.exe` generation requires MSVC Spectre-mitigated libraries and Inno Setup `iscc.exe`.
