import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const codeOssDir = path.join(repoRoot, 'upstream', 'code-oss');
const nodeModulesDir = path.join(codeOssDir, 'node_modules');

if (!fs.existsSync(nodeModulesDir)) {
  throw new Error(`Expected ${nodeModulesDir} to exist. Run npm ci --ignore-scripts first.`);
}

// 1. Ensure node-gyp@13.2.0 (supports VS 2026 / toolset v145) is cached outside repo
const gypCacheDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'brexcode', 'node-gyp-13');
const gypBin = path.join(gypCacheDir, 'node_modules', 'node-gyp', 'bin', 'node-gyp.js');
if (!fs.existsSync(gypBin)) {
  console.log('[BrexCode] Installing node-gyp@13.2.0 into', gypCacheDir);
  fs.mkdirSync(gypCacheDir, { recursive: true });
  execSync(`npm.cmd install --prefix "${gypCacheDir}" node-gyp@13.2.0 --no-save`, { stdio: 'inherit' });
}

// 2. Parse Electron target & disturl from upstream/code-oss/.npmrc
const npmrc = fs.readFileSync(path.join(codeOssDir, '.npmrc'), 'utf8');
const targetMatch = npmrc.match(/target\s*=\s*"?([^"\r\n]+)"?/);
const disturlMatch = npmrc.match(/disturl\s*=\s*"?([^"\r\n]+)"?/);
const electronTarget = targetMatch ? targetMatch[1] : '39.8.0';
const distUrl = disturlMatch ? disturlMatch[1] : 'https://electronjs.org/headers';

// Detect whether Spectre libs are present
const msvcRoot = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\18\\BuildTools\\VC\\Tools\\MSVC';
let hasSpectre = false;
if (fs.existsSync(msvcRoot)) {
  hasSpectre = fs
    .readdirSync(msvcRoot)
    .some((ver) => fs.existsSync(path.join(msvcRoot, ver, 'lib', 'spectre')));
}

if (!hasSpectre) {
  console.warn('[BrexCode] Warning: MSVC Spectre libs not found; passing SpectreMitigation=false for local dev build.');
}

// 3. Locate MSBuild
const msbuildExe = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\18\\BuildTools\\MSBuild\\Current\\Bin\\MSBuild.exe';
if (!fs.existsSync(msbuildExe)) {
  throw new Error(`MSBuild not found at ${msbuildExe}. Run inside VS Developer Command Prompt.`);
}

const nativePackages = [
  '@parcel/watcher',
  '@vscode/deviceid',
  '@vscode/native-watchdog',
  '@vscode/policy-watcher',
  '@vscode/spdlog',
  '@vscode/sqlite3',
  '@vscode/windows-ca-certs',
  '@vscode/windows-mutex',
  '@vscode/windows-process-tree',
  '@vscode/windows-registry',
  'kerberos',
  'native-is-elevated',
  'native-keymap',
  'node-pty',
  'windows-foreground-love',
];

for (const pkgName of nativePackages) {
  const pkgDir = path.join(nodeModulesDir, ...pkgName.split('/'));
  if (!fs.existsSync(path.join(pkgDir, 'binding.gyp'))) {
    console.log(`[BrexCode] Skipping ${pkgName} (no binding.gyp)`);
    continue;
  }

  console.log(`[BrexCode] Configuring & building ${pkgName} for Electron ${electronTarget}...`);
  const cfg = spawnSync(
    process.execPath,
    [
      gypBin,
      'configure',
      `--target=${electronTarget}`,
      '--arch=x64',
      `--dist-url=${distUrl}`,
      '--runtime=electron',
    ],
    { cwd: pkgDir, stdio: 'inherit' }
  );
  if (cfg.status !== 0) {
    throw new Error(`node-gyp configure failed for ${pkgName}`);
  }

  const props = hasSpectre
    ? 'Configuration=Release;Platform=x64'
    : 'Configuration=Release;Platform=x64;SpectreMitigation=false';

  const msb = spawnSync(
    msbuildExe,
    [
      path.join(pkgDir, 'build', 'binding.sln'),
      '/clp:Verbosity=minimal',
      '/nologo',
      '/maxcpucount',
      `/p:${props}`,
    ],
    { cwd: pkgDir, stdio: 'inherit' }
  );
  if (msb.status !== 0) {
    throw new Error(`MSBuild failed for ${pkgName}`);
  }
}

// 4. Run node-pty post-install (copies conpty.dll & OpenConsole.exe)
const nodePtyPost = path.join(nodeModulesDir, 'node-pty', 'scripts', 'post-install.js');
if (fs.existsSync(nodePtyPost)) {
  console.log('[BrexCode] Running node-pty post-install...');
  execSync(`"${process.execPath}" "${nodePtyPost}"`, {
    cwd: path.join(nodeModulesDir, 'node-pty'),
    stdio: 'inherit',
  });
}

// 5. Run @vscode/ripgrep postinstall
const rgPost = path.join(nodeModulesDir, '@vscode', 'ripgrep', 'lib', 'postinstall.js');
if (fs.existsSync(rgPost)) {
  console.log('[BrexCode] Running @vscode/ripgrep postinstall...');
  execSync(`"${process.execPath}" "${rgPost}"`, {
    cwd: path.join(nodeModulesDir, '@vscode', 'ripgrep'),
    stdio: 'inherit',
  });
}

// 6. Run electron postinstall (downloads Electron 39.8.0)
const electronInstall = path.join(nodeModulesDir, 'electron', 'install.js');
if (fs.existsSync(electronInstall)) {
  console.log('[BrexCode] Running electron install.js...');
  execSync(`"${process.execPath}" "${electronInstall}"`, {
    cwd: path.join(nodeModulesDir, 'electron'),
    stdio: 'inherit',
  });
}

// 7. Install JS-only Code OSS sub-directories (build, build/vite, extensions/*)
const subDirs = [
  'build',
  'build/vite',
  'extensions',
  ...fs
    .readdirSync(path.join(codeOssDir, 'extensions'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join('extensions', d.name))
    .filter((rel) => fs.existsSync(path.join(codeOssDir, rel, 'package-lock.json'))),
];

// Include language server subdirs with package-lock.json
for (const serverSub of [
  'extensions/css-language-features/server',
  'extensions/html-language-features/server',
  'extensions/json-language-features/server',
  '.vscode/extensions/vscode-selfhost-import-aid',
  '.vscode/extensions/vscode-selfhost-test-provider',
  '.vscode/extensions/vscode-extras',
]) {
  if (fs.existsSync(path.join(codeOssDir, serverSub, 'package-lock.json'))) {
    subDirs.push(serverSub);
  }
}

for (const rel of subDirs) {
  const dir = path.join(codeOssDir, rel);
  if (!fs.existsSync(path.join(dir, 'package-lock.json'))) continue;
  console.log(`[BrexCode] npm ci --ignore-scripts in ${rel}...`);
  execSync('npm.cmd ci --ignore-scripts --maxsockets=4 --fetch-retries=6', {
    cwd: dir,
    stdio: 'inherit',
  });
}

// Strip non-win32-x64 native prebuilds so rcedit.exe can stamp all packaged PE binaries
const ptyPrebuildsDir = path.join(nodeModulesDir, 'node-pty', 'prebuilds');
if (fs.existsSync(ptyPrebuildsDir)) {
  for (const dirName of fs.readdirSync(ptyPrebuildsDir)) {
    if (dirName !== 'win32-x64') {
      fs.rmSync(path.join(ptyPrebuildsDir, dirName), { recursive: true, force: true });
    }
  }
}

console.log('[BrexCode] Windows Code OSS native & subpackage preparation complete.');
