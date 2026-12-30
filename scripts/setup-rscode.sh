#!/usr/bin/env bash
set -euo pipefail

RSCODE_REPO="${1:-https://github.com/rokartur/rscode.git}"
RSCODE_REF="${2:-main}"
VSCODE_TAG="${3:-1.151.0}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RSCODE_DIR="$REPO_ROOT/upstream/rscode"
VSCODE_DIR="$RSCODE_DIR/upstream"

if [ ! -f "$RSCODE_DIR/native/Cargo.toml" ]; then
  echo "[BrexCode] Cloning rscode ($RSCODE_REF) into $RSCODE_DIR..."
  git clone --depth 1 --branch "$RSCODE_REF" -c core.autocrlf=false -c core.eol=lf "$RSCODE_REPO" "$RSCODE_DIR"
else
  echo "[BrexCode] upstream/rscode already present at $RSCODE_DIR"
fi

if [ ! -f "$VSCODE_DIR/package.json" ]; then
  echo "[BrexCode] Cloning VS Code $VSCODE_TAG into $VSCODE_DIR..."
  git clone --depth 1 --branch "$VSCODE_TAG" -c core.autocrlf=false -c core.eol=lf https://github.com/microsoft/vscode.git "$VSCODE_DIR"
fi

(
  cd "$VSCODE_DIR"
  pnpm install --ignore-scripts --network-concurrency 4
  (cd build && pnpm install --network-concurrency 4)
  VSCODE_SKIP_NODE_VERSION_CHECK=1 NODE_OPTIONS="--max-old-space-size=8192" pnpm run gulp compile-extensions
  VSCODE_SKIP_NODE_VERSION_CHECK=1 NODE_OPTIONS="--max-old-space-size=8192" pnpm run gulp compile-extension-media
)

(
  cd "$REPO_ROOT"
  cargo build --bin brexcode-core --bin brexcode-agents --release
  pnpm build
  node "$REPO_ROOT/apps/brexcode-extension/scripts/sync-assets.mjs"
  node "$REPO_ROOT/scripts/apply-branding.mjs"
)

(
  cd "$RSCODE_DIR"
  if [ -f "port/tools/build/fetch-ghostty-zig-packages" ]; then
    bash port/tools/build/fetch-ghostty-zig-packages
  fi
  bash port/tools/build/fetch-builtin-extensions
  bun port/tools/build/build-exthost
)

echo "[BrexCode] Native Rust + GPUI workspace ready. Next: cd upstream/rscode/native && cargo build --release -p app --locked"
