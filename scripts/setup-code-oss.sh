#!/usr/bin/env bash
set -euo pipefail

UPSTREAM_REPO="${1:-https://github.com/microsoft/vscode.git}"
TAG="${2:-1.100.0}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="$REPO_ROOT/upstream/code-oss"

if [ ! -d "$TARGET_DIR" ]; then
  echo "[BrexCode] Cloning Code OSS tag $TAG into $TARGET_DIR..."
  git clone --depth 1 --branch "$TAG" "$UPSTREAM_REPO" "$TARGET_DIR"
else
  echo "[BrexCode] upstream/code-oss already exists at $TARGET_DIR"
fi

echo "[BrexCode] Building BrexCode UI and extension..."
pnpm --dir "$REPO_ROOT" build

echo "[BrexCode] Applying BrexCode branding and linking built-in extension..."
node "$REPO_ROOT/scripts/apply-branding.mjs"

echo ""
echo "Next steps to compile and run branded Code OSS on Linux:"
echo "  1. Install OS deps: build-essential libx11-dev libxkbfile-dev libsecret-1-dev libkrb5-dev pkg-config python3"
echo "  2. cd upstream/code-oss && npm ci && npm run compile"
echo "  3. ./scripts/code.sh"
