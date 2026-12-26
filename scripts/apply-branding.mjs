import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const codeOssDir = path.join(repoRoot, 'upstream', 'code-oss');
const brandProductPath = path.join(repoRoot, 'resources', 'branding', 'product.json');

if (!fs.existsSync(codeOssDir)) {
  console.error(`[BrexCode] upstream/code-oss not found at ${codeOssDir}. Run setup-code-oss first.`);
  process.exit(1);
}

const upstreamProductPath = path.join(codeOssDir, 'product.json');
const upstreamProduct = fs.existsSync(upstreamProductPath)
  ? JSON.parse(fs.readFileSync(upstreamProductPath, 'utf8'))
  : {};
const brandProduct = JSON.parse(fs.readFileSync(brandProductPath, 'utf8'));

const mergedProduct = {
  ...upstreamProduct,
  ...brandProduct,
  builtInExtensions: [
    ...(Array.isArray(upstreamProduct.builtInExtensions) ? upstreamProduct.builtInExtensions : []),
    ...(Array.isArray(brandProduct.builtInExtensions) ? brandProduct.builtInExtensions : []),
  ],
};
delete mergedProduct.webviewContentExternalBaseUrlTemplate;
delete mergedProduct.trustedExtensionAuthAccess;

fs.writeFileSync(upstreamProductPath, JSON.stringify(mergedProduct, null, 2) + '\n', 'utf8');

const extSource = path.join(repoRoot, 'apps', 'brexcode-extension');
const extTarget = path.join(codeOssDir, 'extensions', 'brexcode-ai');
fs.rmSync(extTarget, { recursive: true, force: true });
fs.mkdirSync(extTarget, { recursive: true });

for (const item of ['dist', 'media', 'themes']) {
  const src = path.join(extSource, item);
  if (fs.existsSync(src)) {
    fs.cpSync(src, path.join(extTarget, item), { recursive: true });
  }
}

const extPkgPath = path.join(extSource, 'package.json');
if (fs.existsSync(extPkgPath)) {
  const extPkg = JSON.parse(fs.readFileSync(extPkgPath, 'utf8'));
  delete extPkg.dependencies;
  delete extPkg.devDependencies;
  delete extPkg.scripts;
  fs.writeFileSync(path.join(extTarget, 'package.json'), JSON.stringify(extPkg, null, 2) + '\n', 'utf8');
}

// Keep pre-bundled .build/extensions/brexcode-ai in sync when incremental packaging runs
const builtExtensionsRoot = path.join(codeOssDir, '.build', 'extensions');
if (fs.existsSync(builtExtensionsRoot)) {
  const builtExtTarget = path.join(builtExtensionsRoot, 'brexcode-ai');
  fs.rmSync(builtExtTarget, { recursive: true, force: true });
  fs.cpSync(extTarget, builtExtTarget, { recursive: true });
}

const iconSrc = path.join(repoRoot, 'resources', 'icons', 'brexcode-logo.svg');
const linuxIconTarget = path.join(codeOssDir, 'resources', 'linux', 'brexcode.svg');
if (fs.existsSync(iconSrc)) {
  fs.mkdirSync(path.dirname(linuxIconTarget), { recursive: true });
  fs.copyFileSync(iconSrc, linuxIconTarget);
}

const icoSrc = path.join(repoRoot, 'resources', 'icons', 'brexcode.ico');
const winIconTarget = path.join(codeOssDir, 'resources', 'win32', 'code.ico');
if (fs.existsSync(icoSrc)) {
  fs.mkdirSync(path.dirname(winIconTarget), { recursive: true });
  fs.copyFileSync(icoSrc, winIconTarget);
}

console.log('[BrexCode] Applied product.json branding, icons, and built-in extension into upstream/code-oss.');
