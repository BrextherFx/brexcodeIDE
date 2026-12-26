import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CompositeSecretResolver,
  loadWorkspaceIgnoreMatcher,
  OsSecureCredentialStore,
  resolveBrexCodePaths,
  validateEndpointUrl,
} from './index.js';

describe('config', () => {
  it('resolves Windows and Linux standard app-data paths', () => {
    const win = resolveBrexCodePaths(
      { APPDATA: 'C:\\Users\\dev\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
      'win32'
    );
    expect(win.settingsPath).toContain('BrexCode');
    expect(win.databasePath).toContain('brexcode.db');

    const linux = resolveBrexCodePaths(
      { XDG_CONFIG_HOME: '/home/dev/.config', XDG_DATA_HOME: '/home/dev/.local/share', XDG_CACHE_HOME: '/home/dev/.cache' },
      'linux'
    );
    expect(linux.configDir).toBe(path.join('/home/dev/.config', 'brexcode'));
    expect(linux.databasePath).toBe(path.join('/home/dev/.local/share', 'brexcode', 'state', 'brexcode.db'));
  });

  it('resolves env and volatile credential references without leaking plaintext defaults', async () => {
    const resolver = new CompositeSecretResolver({ OPENAI_API_KEY: 'sk-test-env' });
    expect(await resolver.resolve('env:OPENAI_API_KEY')).toBe('sk-test-env');
    resolver.setVolatile('keychain:anthropic', 'sk-ant-volatile');
    expect(await resolver.resolve('keychain:anthropic')).toBe('sk-ant-volatile');
    expect(await resolver.resolve('env:MISSING')).toBeUndefined();
  });

  it('ignores secrets, node_modules, and .brexcodeignore entries', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-cfg-'));
    try {
      fs.writeFileSync(path.join(tmp, '.brexcodeignore'), 'generated/\n*.log\n');
      const matcher = loadWorkspaceIgnoreMatcher(tmp);
      expect(matcher.isIgnored('.env')).toBe(true);
      expect(matcher.isIgnored('.env.local')).toBe(true);
      expect(matcher.isIgnored('node_modules/pkg/index.js')).toBe(true);
      expect(matcher.isIgnored('generated/schema.ts')).toBe(true);
      expect(matcher.isIgnored('app.log')).toBe(true);
      expect(matcher.isIgnored('src/index.ts')).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('stores, checks, resolves, and deletes encrypted credentials via OS vault backend', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-vault-'));
    try {
      const store = new OsSecureCredentialStore({
        stateDir: tmp,
        ...(process.platform === 'win32'
          ? {}
          : {
              customAdapter: {
                protect: (s) => Buffer.from(s, 'utf8').toString('base64'),
                unprotect: (c) => Buffer.from(c, 'base64').toString('utf8'),
              },
            }),
      });
      await store.setSecret('os:openai', 'sk-test-vault-secret-1234');
      expect(await store.hasSecret('os:openai')).toBe(true);

      const resolver = new CompositeSecretResolver({}, store);
      expect(await resolver.has('os:openai')).toBe(true);
      expect(await resolver.resolve('os:openai')).toBe('sk-test-vault-secret-1234');

      const vaultContents = fs.readFileSync(path.join(tmp, 'credentials.dpapi'), 'utf8');
      expect(vaultContents).not.toContain('sk-test-vault-secret-1234');

      expect(await store.deleteSecret('os:openai')).toBe(true);
      expect(await resolver.resolve('os:openai')).toBeUndefined();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 20_000);

  it('validates local vs remote model endpoint URLs', () => {
    expect(() => validateEndpointUrl('http://127.0.0.1:1234/v1', true)).not.toThrow();
    expect(() => validateEndpointUrl('https://example.com/v1', true)).toThrow(/loopback/i);
    expect(() => validateEndpointUrl('ftp://example.com', false)).toThrow(/protocol/i);
  });
});
