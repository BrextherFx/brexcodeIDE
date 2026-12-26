import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

const sourceRoots = ['apps', 'packages', 'crates', 'resources', 'scripts'];
const secretRegexes = [
  /sk-[A-Za-z0-9]{24,}/,
  /sk-ant-[A-Za-z0-9\-_]{24,}/,
  /AIza[0-9A-Za-z\-_]{35}/,
  /AKIA[0-9A-Z]{16}/,
];

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'out' ||
      entry.name === 'target' ||
      entry.name === '.git'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|mjs|json|rs|toml|ps1|sh)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

for (const root of sourceRoots) {
  for (const file of walkFiles(path.join(repoRoot, root))) {
    const rel = path.relative(repoRoot, file);
    if (rel.endsWith('.test.ts') || rel.endsWith('.test.tsx') || rel.includes('lint.mjs')) {
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    for (const regex of secretRegexes) {
      if (regex.test(content)) {
        errors.push(`Potential hardcoded credential pattern (${regex}) in ${rel}`);
      }
    }
  }
}

for (const brandFile of ['product.json', 'rscode-product.json']) {
  const brandingPath = path.join(repoRoot, 'resources', 'branding', brandFile);
  const branding = JSON.parse(fs.readFileSync(brandingPath, 'utf8'));
  if (!/^BrexCode(\s+AI)?$/.test(branding.nameLong ?? '') || branding.nameShort !== 'BrexCode' || branding.extensionsGallery?.serviceUrl?.includes('visualstudio.com')) {
    errors.push(`resources/branding/${brandFile} must use BrexCode branding and non-Microsoft gallery`);
  }
}

const cargoFmt = spawnSync('cargo', ['fmt', '--all', '--', '--check'], {
  cwd: repoRoot,
  stdio: 'inherit',
});
if (cargoFmt.status !== 0) {
  errors.push('cargo fmt --all -- --check failed');
}

if (errors.length > 0) {
  console.error('\n[lint] Failed checks:');
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log('[lint] Secret scan, branding check, and Rust fmt check passed.');
