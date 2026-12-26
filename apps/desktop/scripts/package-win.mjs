import { packager } from '@electron/packager';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(desktopRoot, '../..');
const stageDir = path.join(desktopRoot, '.stage-app');
const outDir = path.join(repoRoot, 'release');
const iconPath = path.join(repoRoot, 'resources', 'icons', 'brexcode.ico');

await import('./generate-icon.mjs');

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

fs.writeFileSync(
  path.join(stageDir, 'package.json'),
  JSON.stringify(
    {
      name: 'brexcode',
      productName: 'BrexCode AI',
      version: '0.1.0',
      description: 'BrexCode AI Desktop Development Environment',
      main: 'dist-electron/main.cjs',
    },
    null,
    2
  )
);

fs.cpSync(path.join(desktopRoot, 'dist-electron'), path.join(stageDir, 'dist-electron'), { recursive: true });
fs.cpSync(path.join(desktopRoot, 'dist-renderer'), path.join(stageDir, 'dist-renderer'), { recursive: true });
if (fs.existsSync(iconPath)) {
  fs.copyFileSync(iconPath, path.join(stageDir, 'dist-electron', 'brexcode.ico'));
}

fs.mkdirSync(outDir, { recursive: true });
const appPaths = await packager({
  dir: stageDir,
  out: outDir,
  name: 'BrexCode',
  platform: 'win32',
  arch: 'x64',
  overwrite: true,
  asar: false,
  prune: false,
  icon: iconPath,
  appVersion: '0.1.0',
  win32metadata: {
    CompanyName: 'BrexCode',
    FileDescription: 'BrexCode AI Desktop IDE',
    ProductName: 'BrexCode AI',
    OriginalFilename: 'BrexCode.exe',
  },
});

fs.rmSync(stageDir, { recursive: true, force: true });
console.log('[desktop] packaged Windows executable at:', appPaths.join(', '));
