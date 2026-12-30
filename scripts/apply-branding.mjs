import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rscodeDir = path.join(repoRoot, 'upstream', 'rscode');
const upstreamDir = path.join(rscodeDir, 'upstream');
const brandProductPath = path.join(repoRoot, 'resources', 'branding', 'rscode-product.json');

if (!fs.existsSync(rscodeDir) || !fs.existsSync(path.join(rscodeDir, 'port', 'product.json'))) {
  console.error(`[BrexCode] upstream/rscode not found at ${rscodeDir}. Run setup-rscode first.`);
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

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`[BrexCode] Required asset missing: ${src}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

// 1. Merge port/product.json with BrexCode identity, preserving rscode's extensionEnabledApiProposals & open stores
const portProductPath = path.join(rscodeDir, 'port', 'product.json');
const currentPortProduct = JSON.parse(fs.readFileSync(portProductPath, 'utf8'));
const brandOverlay = JSON.parse(fs.readFileSync(brandProductPath, 'utf8'));

const mergedProduct = {
  ...currentPortProduct,
  ...brandOverlay,
  extensionEnabledApiProposals: currentPortProduct.extensionEnabledApiProposals ?? {},
  extensionStores: currentPortProduct.extensionStores ?? [
    {
      id: 'open-vsx',
      name: 'Open VSX',
      type: 'vscode',
      url: 'https://open-vsx.org/vscode/gallery',
    },
  ],
  portBuiltInExtensions: currentPortProduct.portBuiltInExtensions ?? [],
};

fs.writeFileSync(portProductPath, JSON.stringify(mergedProduct, null, '\t') + '\n', 'utf8');

// 2. Sync built-in BrexCode AI extension into upstream/rscode/extensions/builtin/brexcode-ai
const extSource = path.join(repoRoot, 'apps', 'brexcode-extension');
const extTarget = path.join(rscodeDir, 'extensions', 'builtin', 'brexcode-ai');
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

// Rebrand bundled cursor/graphite themes inside extensions/rscode-theme -> BrexCode Themes
patchFile(path.join(rscodeDir, 'extensions', 'rscode-theme', 'package.json'), (raw) => {
  const pkg = JSON.parse(raw);
  pkg.publisher = 'brexcode';
  pkg.displayName = 'BrexCode Themes';
  pkg.author = {
    name: 'BrexCode',
    url: 'https://github.com/BrextherFx/brexcodeIDE',
  };
  if (Array.isArray(pkg.contributes?.themes)) {
    pkg.contributes.themes = pkg.contributes.themes.map((t) => ({
      ...t,
      label: String(t.label).replace(/\bRSCode\b/g, 'BrexCode'),
      id: String(t.id ?? t.label).replace(/\bRSCode\b/g, 'BrexCode'),
    }));
  }
  return JSON.stringify(pkg, null, 2) + '\n';
});

// 3. Copy 乙-B BrexCode icons, Windows Setup BMPs, GPUI letterpress watermark, and titlebar icon
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode.ico'), path.join(rscodeDir, 'port', 'AppIcon.ico'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'server', 'code-512.png'), path.join(rscodeDir, 'port', 'AppIcon.png'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode-256.png'), path.join(rscodeDir, 'port', 'assets', 'icon.png'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'brexcode-banner.png'), path.join(rscodeDir, 'port', 'assets', 'readme-banner.png'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'win32', 'inno-big-250.bmp'), path.join(rscodeDir, 'port', 'assets', 'wizard.bmp'));
copyIfExists(path.join(repoRoot, 'resources', 'icons', 'win32', 'inno-small-250.bmp'), path.join(rscodeDir, 'port', 'assets', 'wizard-small.bmp'));
copyIfExists(
  path.join(repoRoot, 'resources', 'icons', 'brexcode-gpui-letterpress.svg'),
  path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'workbench', 'letterpress.svg')
);

const actSvgPath = path.join(repoRoot, 'resources', 'icons', 'brexcode-activity.svg');
const titlebarSvg = fs.readFileSync(actSvgPath, 'utf8').replaceAll('currentColor', '#EDEDED');
const upstreamCodeIcon = path.join(upstreamDir, 'src', 'vs', 'workbench', 'browser', 'media', 'code-icon.svg');
if (fs.existsSync(path.dirname(upstreamCodeIcon))) {
  fs.writeFileSync(upstreamCodeIcon, titlebarSvg, 'utf8');
}

// 4. Patch Rust native crates so user data dir, secret service, proxy agent, URL scheme, and tests use BrexCode
patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'main.rs'), (raw) =>
  raw
    .replace(
      'let dir = home.join(".rscode");',
      'let folder = product::get("dataFolderName").as_str().unwrap_or(".brexcode");\n            let dir = home.join(folder);'
    )
    .replace(
      'extensions.retain(|extension| !workspace_trust::disabled_when_untrusted(extension, workspace.as_ref(), &configured));',
      'extensions.retain(|extension| {\n            let ws = if extension.location.starts_with(&app_root) { None } else { workspace.as_ref() };\n            !workspace_trust::disabled_when_untrusted(extension, ws, &configured)\n        });'
    )
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'webview', 'windows.rs'), (raw) =>
  raw.replace('let class = w!("RSCodeWebviewHost");', 'let class = w!("BrexCodeWebviewHost");')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'config', 'src', 'service.rs'), (raw) =>
  raw
    .replace(
      'pub const FOLDER_CONFIG_DIRS: [&str; 3] = [".vscode", ".vsrustium", ".rscode"];',
      'pub const FOLDER_CONFIG_DIRS: [&str; 4] = [".vscode", ".vsrustium", ".rscode", ".brexcode"];'
    )
    .replace(
      '[".rscode", ".vsrustium"].map(',
      '[".brexcode", ".rscode", ".vsrustium"].map('
    )
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'session.rs'), (raw) =>
  raw
    .replace('pub const URL_PROTOCOL: &str = "rscode";', 'pub const URL_PROTOCOL: &str = "brexcode";')
    .replace('"scheme": "rscode"', '"scheme": "brexcode"')
    .replace('assert_eq!(init.fields["environment"]["appName"], "RSCode");', 'assert_eq!(init.fields["environment"]["appName"], "BrexCode");')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'main_thread_secret_state.rs'), (raw) =>
  raw.replace('const SERVICE: &str = "Code - OSS Secret Storage";', 'const SERVICE: &str = "BrexCode Secret Storage";')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'workbench', 'proxy_auth.rs'), (raw) =>
  raw.replace('const SERVICE: &str = "Code - OSS Proxy Credentials";', 'const SERVICE: &str = "BrexCode Proxy Credentials";')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'request', 'windows.rs'), (raw) =>
  raw.replace('let agent = wide("RSCode");', 'let agent = wide("BrexCode");')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'system_wide_keybindings', 'windows.rs'), (raw) =>
  raw.replace('let class = w!("RSCodeGlobalShortcuts");', 'let class = w!("BrexCodeGlobalShortcuts");')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'config', 'src', 'registry.rs'), (raw) =>
  raw.replace('releases of RSCode.', 'releases of BrexCode.')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'lib.rs'), (raw) =>
  raw.replace('which RSCode then uses, or start RSCode with --node', 'which BrexCode then uses, or start BrexCode with --node')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'config', 'port-settings.json'), (raw) =>
  raw
    .replace(/A signed static RSCode index/g, 'A signed static BrexCode index')
    .replace(/"RSCode:/g, '"BrexCode:')
    .replace('The RSCode icon: a slanted block cursor with two eyes on an orange background.', 'The BrexCode icon: monochrome Yi-B graphite mark.')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'config', 'core-settings.json'), (raw) =>
  raw.replace(/Code - OSS Dev/g, 'BrexCode')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'app_icon', 'tests.rs'), (raw) =>
  raw.replace('assert_eq!(app_id(Some(name.clone()), true).as_deref(), Some("rscode"));', 'assert_eq!(app_id(Some(name.clone()), true).as_deref(), Some("brexcode"));')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'extension_validator', 'tests.rs'), (raw) =>
  raw.replace('Extension is not compatible with RSCode 1.147.0.', 'Extension is not compatible with BrexCode 1.147.0.')
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'exthost', 'src', 'extension_management', 'tests.rs'), (raw) =>
  raw.replace("not compatible with RSCode '1.147.0'.", "not compatible with BrexCode '1.147.0'.")
);

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'update', 'tests.rs'), (raw) =>
  raw
    .replaceAll('https://github.com/rokartur/rscode/releases/download/pre-release/', 'https://github.com/BrextherFx/brexcodeIDE/releases/download/pre-release/')
    .replaceAll('https://github.com/rokartur/rscode/releases/latest', 'https://github.com/BrextherFx/brexcodeIDE/releases/latest')
    .replaceAll('https://github.com/rokartur/rscode/releases', 'https://github.com/BrextherFx/brexcodeIDE/releases')
    .replaceAll('RSCode-darwin-arm64.zip', 'BrexCode-darwin-arm64.zip')
    .replaceAll('RSCodeUserSetup.exe', 'BrexCodeUserSetup.exe')
    .replaceAll('RSCodeSetup-bbbb.exe', 'BrexCodeSetup-bbbb.exe')
);

// 5. Patch Windows packaging & Inno Setup scripts for BrexCode filenames, publisher, and repo URLs
patchFile(path.join(rscodeDir, 'port', 'tools', 'windows', 'package-windows'), (raw) => {
  let next = raw
    .replace(
      'const product = await buildProduct();\nconst name = product.applicationName;\nconst out = process.env.OUT ?? join(targetDir, `${product.nameShort}-${platform}-${arch}`);',
      'const product = await buildProduct();\nconst name = product.applicationName;\nconst out = process.env.OUT ?? join(targetDir, `${product.nameShort}-${platform}-${arch}`);'
    )
    .replaceAll('RSCode-${displayVersion', '${product.nameShort}-${displayVersion');
  if (!next.includes('brexcode-agents.exe')) {
    next = next.replace(
      'const shellCommand = readFileSync(join(vscodeSrc, \'resources/win32/bin/code.cmd\'), \'utf8\').replaceAll(\'@@NAME@@\', name);',
      'const agentsSrc = join(process.cwd(), \'extensions/builtin/brexcode-ai/media/bin/brexcode-agents.exe\');\nif (await Bun.file(agentsSrc).exists()) { cpSync(agentsSrc, join(out, \'brexcode-agents.exe\')); }\nconst shellCommand = readFileSync(join(vscodeSrc, \'resources/win32/bin/code.cmd\'), \'utf8\').replaceAll(\'@@NAME@@\', name);'
    );
  }
  return next;
});

patchFile(path.join(rscodeDir, 'port', 'tools', 'windows', 'user-setup'), (raw) =>
  raw.replace('const source = join(targetDir, `RSCode-win32-${arch}`);', 'const source = join(targetDir, `BrexCode-win32-${arch}`);')
);

patchFile(path.join(rscodeDir, 'port', 'tools', 'windows', 'code.iss'), (raw) => {
  let next = raw
    .replaceAll('https://github.com/rokartur/rscode/issues', 'https://github.com/BrextherFx/brexcodeIDE/issues')
    .replaceAll('https://github.com/rokartur/rscode/releases', 'https://github.com/BrextherFx/brexcodeIDE/releases')
    .replaceAll('https://github.com/rokartur/rscode', 'https://github.com/BrextherFx/brexcodeIDE')
    .replace('unrecognized RSCode installation.', 'unrecognized BrexCode installation.');
  if (next.includes('Name: "{group}\\{#NameLong}"; Filename: "{app}\\{#ApplicationName}.exe"')) {
    next = next
      .replace(
        'Name: "{group}\\{#NameLong}"; Filename: "{app}\\{#ApplicationName}.exe"\nName: "{group}\\BrexCode Agents"; Filename: "{app}\\brexcode-agents.exe"\nName: "{autodesktop}\\{#NameLong}"; Filename: "{app}\\{#ApplicationName}.exe"; Tasks: desktopicon\nName: "{autodesktop}\\BrexCode Agents"; Filename: "{app}\\brexcode-agents.exe"; Tasks: desktopicon',
        'Name: "{group}\\{#NameLong}"; Filename: "{app}\\brexcode-agents.exe"\nName: "{group}\\BrexCode IDE"; Filename: "{app}\\{#ApplicationName}.exe"; Parameters: "--ide"\nName: "{autodesktop}\\{#NameLong}"; Filename: "{app}\\brexcode-agents.exe"; Tasks: desktopicon'
      )
      .replace(
        'Name: "{group}\\{#NameLong}"; Filename: "{app}\\{#ApplicationName}.exe"\nName: "{autodesktop}\\{#NameLong}"; Filename: "{app}\\{#ApplicationName}.exe"; Tasks: desktopicon',
        'Name: "{group}\\{#NameLong}"; Filename: "{app}\\brexcode-agents.exe"\nName: "{group}\\BrexCode IDE"; Filename: "{app}\\{#ApplicationName}.exe"; Parameters: "--ide"\nName: "{autodesktop}\\{#NameLong}"; Filename: "{app}\\brexcode-agents.exe"; Tasks: desktopicon'
      );
  }
  next = next
    .replaceAll(
      'Filename: "{app}\\{#ApplicationName}.exe"; Description: "{cm:LaunchProgram,{#NameLong}}"',
      'Filename: "{app}\\brexcode-agents.exe"; Description: "{cm:LaunchProgram,{#NameLong}}"'
    );
  return next;
});

patchFile(path.join(rscodeDir, 'native', 'crates', 'app', 'src', 'main.rs'), (raw) => {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const norm = raw.replace(/\r\n/g, '\n');
  if (norm.includes('BREXCODE_IDE_MODE')) {
    return raw;
  }
  const patched = norm
    .replace(
      'let args: Vec<String> = std::env::args().collect();',
      'let raw_args: Vec<String> = std::env::args().collect();\n    let has_ide_flag = raw_args.iter().skip(1).any(|a| a == "--ide");\n    let args: Vec<String> = raw_args.into_iter().filter(|a| a != "--ide").collect();'
    )
    .replace(
      '    if args.iter().any(|arg| arg == "--version" || arg == "-v") {\n        println!("{}", cli::version_message());\n        return Ok(());\n    }\n    let socket = launch::socket_path(&user_data);',
      `    if args.iter().any(|arg| arg == "--version" || arg == "-v") {
        println!("{}", cli::version_message());
        return Ok(());
    }
    let force_ide = has_ide_flag
        || std::env::var_os("BREXCODE_IDE_MODE").as_deref() == Some(std::ffi::OsStr::new("1"))
        || args.iter().skip(1).any(|a| {
            matches!(
                a.as_str(),
                "--screenshot"
                    | "--screenshot-keys"
                    | "--screenshot-input"
                    | "--export-default-keybindings"
                    | "--extensionDevelopmentPath"
                    | "--extensionTestsPath"
                    | "--diff"
                    | "-d"
                    | "--merge"
                    | "-m"
                    | "--goto"
                    | "-g"
                    | "--wait"
                    | "-w"
                    | "--status"
                    | "-s"
                    | "--help"
                    | "-h"
                    | "--list-extensions"
                    | "--install-extension"
                    | "--uninstall-extension"
                    | "--new-window"
                    | "-n"
                    | "-"
            ) || a.starts_with("--extensionDevelopmentPath=")
                || a.starts_with("--extensionTestsPath=")
                || a.starts_with("--screenshot")
                || (!a.starts_with('-') && std::path::Path::new(a).is_file())
        });
    if !force_ide {
        if let Ok(exe) = std::env::current_exe() {
            let bin_name = if cfg!(windows) { "brexcode-agents.exe" } else { "brexcode-agents" };
            if let Some(agents_exe) = exe.parent().map(|p| p.join(bin_name)).filter(|p| p.is_file()) {
                let mut cmd = std::process::Command::new(agents_exe);
                if let Some(dir_arg) = args.iter().skip(1).find(|a| !a.starts_with('-') && std::path::Path::new(a).is_dir()) {
                    cmd.arg(dir_arg);
                }
                if cmd.spawn().is_ok() {
                    return Ok(());
                }
            }
        }
    }
    let socket = launch::socket_path(&user_data);`
    );
  return eol === '\r\n' ? patched.replace(/\n/g, '\r\n') : patched;
});

// 6. Patch Linux packaging templates & scripts
patchFile(path.join(rscodeDir, 'port', 'tools', 'linux', 'package-linux'), (raw) => {
  let next = raw
    .replace(
      'const out = process.env.OUT ?? join(targetDir, `RSCode-${platform}-${arch}`);\nconst product = await buildProduct();\nconst name = product.applicationName;',
      'const product = await buildProduct();\nconst name = product.applicationName;\nconst out = process.env.OUT ?? join(targetDir, `${product.nameShort}-${platform}-${arch}`);'
    )
    .replaceAll('RSCode-${displayVersion', '${product.nameShort}-${displayVersion');
  if (!next.includes('brexcode-agents')) {
    next = next.replace(
      "cpSync(join(targetDir, 'release/rscode'), join(out, name));",
      "cpSync(join(targetDir, 'release/rscode'), join(out, name));\nconst agentsLinuxSrc = join(process.cwd(), 'extensions/builtin/brexcode-ai/media/bin/brexcode-agents');\nif (existsSync(agentsLinuxSrc)) { cpSync(agentsLinuxSrc, join(out, 'brexcode-agents')); }"
    );
  }
  return next;
});

patchFile(path.join(rscodeDir, 'port', 'tools', 'linux', 'appimage'), (raw) =>
  raw
    .replace('gh-releases-zsync|rokartur|rscode|$channel|RSCode-*-linux-$asset.AppImage.zsync', 'gh-releases-zsync|BrextherFx|brexcodeIDE|$channel|BrexCode-*-linux-$asset.AppImage.zsync')
    .replace('homepage=https://github.com/rokartur/rscode', 'homepage=https://github.com/BrextherFx/brexcodeIDE')
    .replace('X-AppImage-Name=RSCode', 'X-AppImage-Name=BrexCode')
);

patchFile(path.join(rscodeDir, 'port', 'tools', 'linux', 'code.appdata.xml'), (raw) =>
  raw
    .replace('https://github.com/rokartur/rscode', 'https://github.com/BrextherFx/brexcodeIDE')
    .replace('Visual Studio Code, rebuilt in Rust', 'BrexCode AI — Native Rust + GPUI AI IDE')
    .replace('@@NAME_LONG@@ is a Rust and GPUI port of Visual Studio Code: the same editor, workbench and extensions, as a native app without Electron.', '@@NAME_LONG@@ is a native Rust and GPUI AI-native development environment with full VS Code extension compatibility and local/cloud coding agents.')
);

patchFile(path.join(rscodeDir, 'port', 'tools', 'linux', 'code.spec.template'), (raw) =>
  raw
    .replace('Visual Studio Code, rebuilt in Rust', 'BrexCode AI — Native Rust + GPUI AI IDE')
    .replace('https://github.com/rokartur/rscode', 'https://github.com/BrextherFx/brexcodeIDE')
    .replace('@@NAME_LONG@@ is a Rust and GPUI port of Visual Studio Code: the same editor, workbench and extensions, as a native app without Electron.', '@@NAME_LONG@@ is a native Rust and GPUI AI-native development environment with full VS Code extension compatibility and local/cloud coding agents.')
);

console.log('[BrexCode] Applied complete BrexCode branding, 乙-B icons, GPUI letterpress SVG, Rust patches, Windows/Linux packaging branding, and built-in brexcode-ai extension into upstream/rscode.');
