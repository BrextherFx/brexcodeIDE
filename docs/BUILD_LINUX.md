# Building BrexCode AI on Linux

## Prerequisites (Ubuntu / Debian)

- **Node.js `22.22.0`** (matches `upstream/code-oss/.nvmrc`)
- **pnpm `12.x`** (`npm install -g pnpm`)
- **Rust toolchain (`cargo`, `rustc`)**
- **Python 3.11+** (`python3`, `python3-setuptools`)
- **System build packages** for Electron and Code OSS native addons (`node-pty`, `@vscode/spdlog`, `kerberos`, `native-keymap`):

```bash
sudo apt-get update
sudo apt-get install -y \
  build-essential pkg-config git python3 python3-setuptools \
  libx11-dev libxkbfile-dev libsecret-1-dev libkrb5-dev \
  libgtk-3-dev libnss3 libasound2t64 libxss1 libgbm1
```

On Fedora/RHEL-compatible distributions install `gcc-c++`, `make`, `libX11-devel`, `libxkbfile-devel`, `libsecret-devel`, `krb5-devel`, and `rpm-build`.

Verify prerequisites:

```bash
pnpm check:prereqs
```

## 1. Build TypeScript Packages & Rust Crates

```bash
pnpm install
pnpm build
pnpm build:rust
pnpm test
pnpm test:rust
```

## 2. Clone, Brand & Compile Code OSS (`upstream/code-oss`)

```bash
bash scripts/setup-code-oss.sh
cd upstream/code-oss
npm ci --maxsockets=4 --fetch-retries=8
npm run electron
npm run compile
cd ../..
pnpm codeoss:brand
```

## 3. Launch in Development

Start the AI engine in one terminal and launch Code OSS in another:

```bash
node scripts/dev-workbench.mjs &
VSCODE_SKIP_PRELAUNCH=1 BREXCODE_ENGINE_URL=http://127.0.0.1:4389 ./upstream/code-oss/scripts/code.sh .
```

## 4. Linux Packaging Targets (`.deb`, `.rpm`, AppImage)

From `upstream/code-oss`:

- **Portable tar/dir (`VSCode-linux-x64`)**:
  ```bash
  npm run gulp vscode-linux-x64-min
  ```
- **Debian package (`.deb`)**:
  ```bash
  npm run gulp vscode-linux-x64-build-deb
  ```
- **RPM package (`.rpm`)**:
  ```bash
  npm run gulp vscode-linux-x64-build-rpm
  ```
- **AppImage**: Built in CI (`.github/workflows/release.yml`) from `VSCode-linux-x64` using `appimagetool`.

## Known Platform Notes

- Linux packaging targets are validated and generated on `ubuntu-latest` CI runners (see `.github/workflows/release.yml`); a Windows development machine cannot natively execute Linux `.deb`/`.rpm`/AppImage targets without WSL2 or CI.
- Secret storage uses `libsecret` (`secret-tool`) when running under a D-Bus keyring session, falling back to env/memory credential resolution in headless environments.
