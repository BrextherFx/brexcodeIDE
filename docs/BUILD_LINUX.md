# Building BrexCode AI on Linux

## Prerequisites (Ubuntu / Debian)

- **Node.js `24.x`** and **pnpm `12.x`**
- **Bun `1.4.5`** and **Zig `0.17.1`**
- **Rust toolchain (`cargo`, `rustc`, `clippy`)**
- **System libraries** for GPUI (Vulkan/Wayland/X11/FreeType), WebKitGTK 4.1 webviews, `libsecret`, Kerberos, and packaging (`dpkg-dev`, `rpm`, `squashfs-tools`, `zsync`):

```bash
sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  pkg-config clang git file curl \
  libasound2-dev libfontconfig-dev libfreetype-dev \
  libwayland-dev libx11-xcb-dev libxcb1-dev libxkbcommon-x11-dev \
  libssl-dev libzstd-dev libdbus-1-dev libwebkit2gtk-4.1-dev \
  libsecret-1-dev libkrb5-dev libxkbfile-dev \
  squashfs-tools zsync patchelf dpkg-dev rpm zstd
```

Verify workspace prerequisites:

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

## 2. Hydrate, Brand & Compile Native Rust + GPUI (`upstream/rscode`)

```bash
bash scripts/setup-rscode.sh
cd upstream/rscode/native
CARGO_PROFILE_RELEASE_LTO=thin CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8 cargo build --release -p app --locked
```

## 3. Linux Packaging Targets (`.deb`, `.rpm`, `.tar.gz`, AppImage)

From `upstream/rscode`:

```bash
# Portable tarball, .deb, and .rpm
LINUX_FORMAT=linux bun port/tools/linux/package-linux

# Also include AppImage
bun port/tools/linux/package-linux
```

Packaged outputs are written under `upstream/rscode/native/target/` (`BrexCode-<version>-linux-<arch>.{tar.gz,deb,rpm,AppImage}`).

## Known Platform Notes

- Linux packaging targets are validated and generated on `ubuntu-24.04` GitHub Actions runners (see `.github/workflows/release.yml`).
- Secret storage uses `libsecret` (`secret-tool` / `oo7`) under D-Bus keyring sessions.
