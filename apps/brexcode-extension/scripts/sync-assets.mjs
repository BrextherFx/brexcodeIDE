import fs from 'node:fs';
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

console.log('[brexcode-extension] synced branding, theme, and webview assets.');
