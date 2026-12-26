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

function patchFile(filePath, mutator) {
  if (!fs.existsSync(filePath)) return false;
  const original = fs.readFileSync(filePath, 'utf8');
  const updated = mutator(original);
  if (updated !== original) {
    fs.writeFileSync(filePath, updated, 'utf8');
    return true;
  }
  return false;
}

// 1. Merge product.json and strip Microsoft / GitHub Copilot / proprietary VS Code endpoints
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

for (const key of [
  'webviewContentExternalBaseUrlTemplate',
  'trustedExtensionAuthAccess',
  'chatParticipantRegistry',
  'aiConfig',
  'newsletterSignupUrl',
  'introductoryVideosUrl',
  'tipsAndTricksUrl',
  'updateUrl',
  'downloadUrl',
  'privacyStatementUrl',
  'termsOfUseUrl',
  'linkProtectionTrustedDomains',
]) {
  delete mergedProduct[key];
}

// Keep a valid neutral defaultChatAgent structure so WorkbenchPhase.BlockStartup
// (DefaultAccountService) never throws on undefined while pointing away from Copilot.
mergedProduct.defaultChatAgent = {
  extensionId: 'brexcode.disabled-completions',
  chatExtensionId: 'brexcode.disabled-chat',
  chatExtensionOutputId: 'brexcode.brexcode-ai.BrexCode.log',
  chatExtensionOutputExtensionStateCommand: 'brexcode.openSidebar',
  documentationUrl: 'https://github.com/BrextherFx/brexcodeIDE#readme',
  termsStatementUrl: '',
  privacyStatementUrl: '',
  skusDocumentationUrl: '',
  publicCodeMatchesUrl: '',
  manageSettingsUrl: '',
  managePlanUrl: '',
  manageOverageUrl: '',
  upgradePlanUrl: '',
  signUpUrl: '',
  provider: {
    default: { id: 'brexcode', name: 'BrexCode' },
    enterprise: { id: 'brexcode-enterprise', name: 'BrexCode' },
    google: { id: 'google', name: 'Google' },
    apple: { id: 'apple', name: 'Apple' },
  },
  providerExtensionId: 'brexcode.brexcode-ai',
  providerUriSetting: 'brexcode.auth.uri',
  providerScopes: [[]],
  entitlementUrl: '',
  entitlementSignupLimitedUrl: '',
  chatQuotaExceededContext: 'brexcode.chat.quotaExceeded',
  completionsQuotaExceededContext: 'brexcode.completions.quotaExceeded',
  walkthroughCommand: 'brexcode.openSidebar',
  completionsMenuCommand: 'brexcode.openSidebar',
  completionsRefreshTokenCommand: 'brexcode.openSidebar',
  chatRefreshTokenCommand: 'brexcode.openSidebar',
  generateCommitMessageCommand: 'brexcode.generateCommitMessage',
  resolveMergeConflictsCommand: 'brexcode.openSidebar',
  completionsAdvancedSetting: 'brexcode.advanced',
  completionsEnablementSetting: 'brexcode.enable',
  nextEditSuggestionsSetting: 'brexcode.nextEditSuggestions.enabled',
  tokenEntitlementUrl: '',
  mcpRegistryDataUrl: '',
};

fs.writeFileSync(upstreamProductPath, JSON.stringify(mergedProduct, null, 2) + '\n', 'utf8');

// 2. Patch upstream/code-oss/package.json author/name metadata
patchFile(path.join(codeOssDir, 'package.json'), (raw) => {
  const pkg = JSON.parse(raw);
  pkg.name = 'brexcode';
  pkg.author = { name: 'BrexCode' };
  return JSON.stringify(pkg, null, 2) + '\n';
});

// 3. Sync built-in BrexCode extension into extensions/brexcode-ai and .build/extensions/brexcode-ai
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

const builtExtensionsRoot = path.join(codeOssDir, '.build', 'extensions');
if (fs.existsSync(builtExtensionsRoot)) {
  const builtExtTarget = path.join(builtExtensionsRoot, 'brexcode-ai');
  fs.rmSync(builtExtTarget, { recursive: true, force: true });
  fs.cpSync(extTarget, builtExtTarget, { recursive: true });
}

// 4. Copy 乙-B BrexCode icons, Start Menu tiles, Inno Setup BMPs, Linux/Server assets, and watermarks
const copyIfExists = (src, dest) => {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
};

copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode-logo.svg'), path.join(codeOssDir, 'resources', 'linux', 'brexcode.svg'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode-linux.png'), path.join(codeOssDir, 'resources', 'linux', 'code.png'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode.ico'), path.join(codeOssDir, 'resources', 'win32', 'code.ico'));

const winIconsSrc = path.join(repoRoot, 'resources', 'icons', 'win32');
const winIconsDest = path.join(codeOssDir, 'resources', 'win32');
if (fs.existsSync(winIconsSrc)) {
  for (const name of fs.readdirSync(winIconsSrc)) {
    copyIfExists(path.join(winIconsSrc, name), path.join(winIconsDest, name));
  }
}

const serverIconsSrc = path.join(repoRoot, 'resources', 'icons', 'server');
const serverIconsDest = path.join(codeOssDir, 'resources', 'server');
if (fs.existsSync(serverIconsSrc)) {
  for (const name of fs.readdirSync(serverIconsSrc)) {
    copyIfExists(path.join(serverIconsSrc, name), path.join(serverIconsDest, name));
  }
}
patchFile(path.join(serverIconsDest, 'manifest.json'), (raw) => {
  const m = JSON.parse(raw);
  m.name = 'BrexCode';
  m.short_name = 'BrexCode';
  return JSON.stringify(m, null, 2) + '\n';
});

// Titlebar corner app icon (.window-appicon CSS uses url('../../../media/code-icon.svg'))
const titlebarIconSvg = path.existsSync?.(path.join(repoRoot, 'resources', 'icons', 'brexcode-activity.svg'))
  ? fs.readFileSync(path.join(repoRoot, 'resources', 'icons', 'brexcode-activity.svg'), 'utf8').replaceAll('currentColor', '#EDEDED')
  : null;
const actSvgPath = path.join(repoRoot, 'resources', 'icons', 'brexcode-activity.svg');
const resolvedTitlebarSvg = titlebarIconSvg ?? (fs.existsSync(actSvgPath)
  ? fs.readFileSync(actSvgPath, 'utf8').replaceAll('currentColor', '#EDEDED')
  : '');

if (resolvedTitlebarSvg) {
  for (const target of [
    path.join(codeOssDir, 'src', 'vs', 'workbench', 'browser', 'media', 'code-icon.svg'),
    path.join(codeOssDir, 'out', 'vs', 'workbench', 'browser', 'media', 'code-icon.svg'),
  ]) {
    if (fs.existsSync(path.dirname(target))) {
      fs.writeFileSync(target, resolvedTitlebarSvg, 'utf8');
    }
  }
}

// Editor empty watermark (letterpress-dark/light/hcDark/hcLight.svg)
const watermarkPath = path.join(repoRoot, 'resources', 'icons', 'brexcode-watermark.svg');
if (fs.existsSync(watermarkPath)) {
  const darkWatermark = fs.readFileSync(watermarkPath, 'utf8');
  const lightWatermark = darkWatermark.replaceAll('#EDEDED', '#27272A');
  for (const base of [
    path.join(codeOssDir, 'src', 'vs', 'workbench', 'browser', 'parts', 'editor', 'media'),
    path.join(codeOssDir, 'out', 'vs', 'workbench', 'browser', 'parts', 'editor', 'media'),
    path.join(codeOssDir, 'out-build', 'vs', 'workbench', 'browser', 'parts', 'editor', 'media'),
  ]) {
    if (!fs.existsSync(base)) continue;
    fs.writeFileSync(path.join(base, 'letterpress-dark.svg'), darkWatermark, 'utf8');
    fs.writeFileSync(path.join(base, 'letterpress-hcDark.svg'), darkWatermark, 'utf8');
    fs.writeFileSync(path.join(base, 'letterpress-light.svg'), lightWatermark, 'utf8');
    fs.writeFileSync(path.join(base, 'letterpress-hcLight.svg'), lightWatermark, 'utf8');
  }
}

// 5. Patch Windows Start Menu tile manifest, EXE metadata scripts, and Inno Setup installer definitions
patchFile(path.join(codeOssDir, 'resources', 'win32', 'VisualElementsManifest.xml'), (raw) =>
  raw
    .replace(/BackgroundColor="[^"]*"/, 'BackgroundColor="#111113"')
    .replace(/ShortDisplayName="[^"]*"/, 'ShortDisplayName="BrexCode"')
);

patchFile(path.join(codeOssDir, 'build', 'lib', 'electron.ts'), (raw) =>
  raw
    .replace(/companyName:\s*'Microsoft Corporation'/, "companyName: 'BrexCode'")
    .replace(/copyright:\s*'Copyright \(C\) \d+ Microsoft\. All rights reserved'/, "copyright: 'Copyright (C) 2026 BrexCode. All rights reserved'")
    .replace(/darwinHelpBookFolder:\s*'VS Code HelpBook'/, "darwinHelpBookFolder: 'BrexCode HelpBook'")
    .replace(/darwinHelpBookName:\s*'VS Code HelpBook'/, "darwinHelpBookName: 'BrexCode HelpBook'")
    .replace(/'VS Code workspace file'/g, "'BrexCode workspace file'")
);

patchFile(path.join(codeOssDir, 'build', 'gulpfile.vscode.ts'), (raw) =>
  raw
    .replace(/'CompanyName':\s*'Microsoft Corporation'/, "'CompanyName': 'BrexCode'")
    .replace(/'LegalCopyright':\s*'Copyright \(C\) \d+ Microsoft\. All rights reserved'/, "'LegalCopyright': 'Copyright (C) 2026 BrexCode. All rights reserved'")
);

patchFile(path.join(codeOssDir, 'build', 'win32', 'code.iss'), (raw) =>
  raw
    .replace(/^AppPublisher=.*$/m, 'AppPublisher=BrexCode')
    .replace(/^AppPublisherURL=.*$/m, 'AppPublisherURL=https://github.com/BrextherFx/brexcodeIDE')
    .replace(/^AppSupportURL=.*$/m, 'AppSupportURL=https://github.com/BrextherFx/brexcodeIDE/issues')
    .replace(/^AppUpdatesURL=.*$/m, 'AppUpdatesURL=https://github.com/BrextherFx/brexcodeIDE/releases')
    .replace(/^OutputBaseFilename=.*$/m, 'OutputBaseFilename=BrexCodeSetup')
);

const i18nDir = path.join(codeOssDir, 'build', 'win32', 'i18n');
if (fs.existsSync(i18nDir)) {
  for (const name of fs.readdirSync(i18nDir)) {
    if (name.endsWith('.isl')) {
      patchFile(path.join(i18nDir, name), (raw) =>
        raw.replace(/Visual Studio Code/g, 'BrexCode').replace(/VS Code/g, 'BrexCode')
      );
    }
  }
}

// 6. Replace user-facing "VS Code" / "Code - OSS" strings in Getting Started walkthroughs and Help actions
patchFile(
  path.join(codeOssDir, 'src', 'vs', 'workbench', 'contrib', 'welcomeGettingStarted', 'common', 'gettingStartedContent.ts'),
  (raw) =>
    raw
      .replace(/VS Code Copilot/g, 'BrexCode AI')
      .replace(/Setup VS Code Web/g, 'Setup BrexCode Web')
      .replace(/Setup VS Code Accessibility/g, 'Setup BrexCode Accessibility')
      .replace(/Setup VS Code/g, 'Setup BrexCode')
      .replace(/VS Code's/g, "BrexCode's")
      .replace(/VS Code Settings/g, 'BrexCode Settings')
      .replace(/VS Code extension marketplace/g, 'BrexCode extension marketplace')
      .replace(/\bVS Code\b/g, 'BrexCode')
);

patchFile(
  path.join(codeOssDir, 'src', 'vs', 'workbench', 'browser', 'actions', 'helpActions.ts'),
  (raw) => raw.replace(/VS Code Newsletter/g, 'BrexCode Newsletter')
);

console.log('[BrexCode] Applied complete BrexCode branding, 乙-B icons, EXE metadata, installer branding, and built-in extension into upstream/code-oss.');
