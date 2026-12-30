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

// Include compiled Rust binaries when built
const binDir = path.join(mediaDir, 'bin');
for (const baseName of ['brexcode-core', 'brexcode-agents']) {
  const binName = process.platform === 'win32' ? `${baseName}.exe` : baseName;
  const binSrc = path.join(repoRoot, 'target', 'release', binName);
  if (fs.existsSync(binSrc)) {
    fs.mkdirSync(binDir, { recursive: true });
    fs.copyFileSync(binSrc, path.join(binDir, binName));
  }
}

const icoSrc = path.join(repoRoot, 'resources/icons/brexcode.ico');
if (fs.existsSync(icoSrc)) {
  fs.copyFileSync(icoSrc, path.join(mediaDir, 'brexcode.ico'));
}

console.log('[brexcode-extension] synced branding, theme, webview, and embedded engine assets.');
