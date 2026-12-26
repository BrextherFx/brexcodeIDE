import { build } from 'esbuild';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '../..');

const mediaDir = path.join(extRoot, 'media');
const themesDir = path.join(extRoot, 'themes');
fs.mkdirSync(mediaDir, { recursive: true });
fs.mkdirSync(themesDir, { recursive: true });

const iconSrc = path.join(repoRoot, 'resources/icons/brexcode-activity.svg');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(mediaDir, 'brexcode-activity.svg'));
}

const themeSrc = path.join(repoRoot, 'resources/themes/brexcode-dark.json');
if (fs.existsSync(themeSrc)) {
  fs.copyFileSync(themeSrc, path.join(themesDir, 'brexcode-dark.json'));
}

const uiDistDir = path.join(repoRoot, 'apps/ai-sidebar-ui/dist');
if (fs.existsSync(uiDistDir)) {
  for (const file of ['webview.js', 'webview.css']) {
    const src = path.join(uiDistDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(mediaDir, file));
    }
  }
}

// Bundle self-contained AI Engine sidecar for standalone Code OSS / BrexCode.exe launches
const engineEntry = path.join(repoRoot, 'apps/ai-engine/dist/main.js');
if (fs.existsSync(engineEntry)) {
  await build({
    entryPoints: [engineEntry],
    outfile: path.join(mediaDir, 'ai-engine.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron', 'node:sqlite'],
    logLevel: 'silent',
  });
}

// Bundle Tree-sitter WASM grammars for standalone packaged runtime
try {
  const req = createRequire(path.join(repoRoot, 'packages/codebase-indexer/package.json'));
  const tsEntry = req.resolve('@vscode/tree-sitter-wasm');
  const wasmSrcDir = path.dirname(tsEntry);
  const wasmTargetDir = path.join(mediaDir, 'wasm');
  fs.mkdirSync(wasmTargetDir, { recursive: true });
  for (const file of fs.readdirSync(wasmSrcDir)) {
    if (file.endsWith('.wasm') || file === 'tree-sitter.js') {
      fs.copyFileSync(path.join(wasmSrcDir, file), path.join(wasmTargetDir, file));
    }
  }
} catch {
  // Optional if indexer deps are not yet installed
}

// Include compiled Rust brexcode-core binary when built
const rustBinName = process.platform === 'win32' ? 'brexcode-core.exe' : 'brexcode-core';
const rustBinSrc = path.join(repoRoot, 'target', 'release', rustBinName);
if (fs.existsSync(rustBinSrc)) {
  const binDir = path.join(mediaDir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(rustBinSrc, path.join(binDir, rustBinName));
}

console.log('[brexcode-extension] synced branding, theme, webview, and embedded engine assets.');
