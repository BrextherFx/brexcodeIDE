import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function probe(label, cmd) {
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split(/\r?\n/)[0];
    return { label, ok: true, detail: out };
  } catch {
    return { label, ok: false, detail: 'not found on PATH' };
  }
}

const checks = [
  probe('Node.js', 'node --version'),
  probe('pnpm', 'pnpm --version'),
  probe('Git', 'git --version'),
  probe('Rust cargo', 'cargo --version'),
  probe('Rust rustc', 'rustc --version'),
  probe('Python', process.platform === 'win32' ? 'python --version' : 'python3 --version'),
];

if (process.platform === 'win32') {
  const vsBuildTools = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\18\\BuildTools\\VC';
  const vs2022 = 'C:\\Program Files\\Microsoft Visual Studio\\2022';
  const foundVs = fs.existsSync(vsBuildTools) || fs.existsSync(vs2022);
  checks.push({
    label: 'Visual Studio C++ Build Tools',
    ok: foundVs,
    detail: foundVs ? 'detected' : 'install Desktop development with C++ for Code OSS native modules',
  });
} else {
  checks.push(probe('pkg-config', 'pkg-config --version'));
  checks.push(probe('g++', 'g++ --version'));
}

const codeOssExists = fs.existsSync(path.join(repoRoot, 'upstream', 'code-oss', 'package.json'));
checks.push({
  label: 'Code OSS upstream checkout',
  ok: codeOssExists,
  detail: codeOssExists
    ? 'upstream/code-oss ready'
    : 'run scripts/setup-code-oss.ps1 (Windows) or scripts/setup-code-oss.sh (Linux)',
});

console.log('BrexCode Prerequisite Check\n===========================');
for (const c of checks) {
  console.log(`${c.ok ? '[OK]' : '[MISSING]'} ${c.label}: ${c.detail}`);
}
