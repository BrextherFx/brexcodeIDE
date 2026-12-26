import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolsRoot = path.join(os.homedir(), 'AppData', 'Local', 'BrexCodeTools');

function probe(label, cmd, extraPath = []) {
  try {
    const env = extraPath.length
      ? { ...process.env, PATH: `${extraPath.join(path.delimiter)}${path.delimiter}${process.env.PATH ?? ''}` }
      : process.env;
    const out = execSync(cmd, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim().split(/\r?\n/)[0];
    return { label, ok: true, detail: out };
  } catch {
    return { label, ok: false, detail: 'not found on PATH' };
  }
}

const extraPaths = process.platform === 'win32'
  ? [
      path.join(toolsRoot, 'bun-windows-x64'),
      path.join(toolsRoot, 'zig-x86_64-windows-0.17.1'),
      path.join(toolsRoot, 'jq'),
      'C:\\Program Files\\7-Zip',
      path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Inno Setup 6'),
    ]
  : [];

const checks = [
  probe('Node.js', 'node --version'),
  probe('pnpm', 'pnpm --version'),
  probe('Git', 'git --version'),
  probe('Rust cargo', 'cargo --version'),
  probe('Rust rustc', 'rustc --version'),
  probe('Bun (1.4.5+)', 'bun --version', extraPaths),
  probe('Zig (0.17.1)', 'zig version', extraPaths),
];

if (process.platform === 'win32') {
  const vsBuildTools = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\18\\BuildTools\\VC';
  const vs2022 = 'C:\\Program Files\\Microsoft Visual Studio\\2022';
  const foundVs = fs.existsSync(vsBuildTools) || fs.existsSync(vs2022);
  checks.push({
    label: 'Visual Studio C++ Build Tools',
    ok: foundVs,
    detail: foundVs ? 'detected' : 'install Desktop development with C++ for native GPUI / WebView2 builds',
  });
} else {
  checks.push(probe('pkg-config', 'pkg-config --version'));
  checks.push(probe('clang/g++', 'clang --version || g++ --version'));
}

const rscodeExists = fs.existsSync(path.join(repoRoot, 'upstream', 'rscode', 'native', 'Cargo.toml'));
const vscodeExists = fs.existsSync(path.join(repoRoot, 'upstream', 'rscode', 'upstream', 'package.json'));
checks.push({
  label: 'rscode + VS Code 1.151.0 upstream checkout',
  ok: rscodeExists && vscodeExists,
  detail: rscodeExists && vscodeExists
    ? 'upstream/rscode and upstream/rscode/upstream ready'
    : 'run scripts/setup-rscode.ps1 (Windows) or scripts/setup-rscode.sh (Linux)',
});

console.log('BrexCode Prerequisite Check\n===========================');
for (const c of checks) {
  console.log(`${c.ok ? '[OK]' : '[MISSING]'} ${c.label}: ${c.detail}`);
}
