import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const extRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('brexcode-ai Code OSS extension manifest & assets', () => {
  it('declares sidebar view, commands, shortcuts, dark theme, and untrusted workspace support', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8')) as {
      main: string;
      capabilities?: { untrustedWorkspaces?: { supported?: boolean } };
      contributes: {
        configurationDefaults?: Record<string, unknown>;
        viewsContainers: { secondarySidebar: Array<{ id: string; icon: string }> };
        views: Record<string, Array<{ id: string; type: string }>>;
        commands: Array<{ command: string }>;
        keybindings: Array<{ command: string; key: string }>;
        themes: Array<{ label: string; path: string }>;
      };
    };

    expect(pkg.main).toBe('./dist/extension.js');
    expect(pkg.capabilities?.untrustedWorkspaces?.supported).toBe(true);
    expect(pkg.contributes.configurationDefaults?.['workbench.colorTheme']).toBe('BrexCode Dark');
    expect(pkg.contributes.configurationDefaults?.['chat.disableAIFeatures']).toBe(true);
    expect(pkg.contributes.viewsContainers.secondarySidebar[0]?.id).toBe('brexcode');
    expect(pkg.contributes.views.brexcode?.[0]?.id).toBe('brexcode.aiSidebar');
    expect(pkg.contributes.commands.some((c) => c.command === 'brexcode.openSidebar')).toBe(true);
    expect(pkg.contributes.commands.some((c) => c.command === 'brexcode.openAgentStudio')).toBe(true);
    expect(pkg.contributes.commands.some((c) => c.command === 'brexcode.switchToIde')).toBe(true);
    expect(pkg.contributes.keybindings.some((k) => k.key === 'ctrl+l')).toBe(true);
    expect(pkg.contributes.keybindings.some((k) => k.key === 'ctrl+shift+l')).toBe(true);
    expect(pkg.contributes.themes[0]?.label).toBe('BrexCode Dark');
  });

  it('syncs webview bundle, icon, theme, embedded AI engine, and WASM assets on build', () => {
    for (const rel of [
      'media/brexcode-activity.svg',
      'media/webview.js',
      'media/webview.css',
      'media/ai-engine.cjs',
      'media/wasm/tree-sitter.js',
      'themes/brexcode-dark.json',
    ]) {
      expect(fs.existsSync(path.join(extRoot, rel))).toBe(true);
    }
  });
});
