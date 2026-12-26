import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PermissionPolicy } from '@brexcode/shared-types';

export interface BrexCodePaths {
  configDir: string;
  stateDir: string;
  cacheDir: string;
  databasePath: string;
  indexesDir: string;
  logsDir: string;
  embeddingsDir: string;
  settingsPath: string;
  keybindingsPath: string;
}

/**
 * Resolves platform-standard application data directories for Windows and Linux
 * without hardcoding user-specific paths.
 */
export function resolveBrexCodePaths(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): BrexCodePaths {
  const overrideRoot = env.BREXCODE_DATA_DIR?.trim();
  if (overrideRoot) {
    const root = path.resolve(overrideRoot);
    return buildPaths(
      path.join(root, 'config'),
      path.join(root, 'state'),
      path.join(root, 'cache')
    );
  }

  const home = os.homedir();
  if (platform === 'win32') {
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return buildPaths(
      path.join(roaming, 'BrexCode', 'config'),
      path.join(local, 'BrexCode', 'state'),
      path.join(local, 'BrexCode', 'cache')
    );
  }

  const xdgConfig = env.XDG_CONFIG_HOME || path.join(home, '.config');
  const xdgData = env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const xdgCache = env.XDG_CACHE_HOME || path.join(home, '.cache');
  return buildPaths(
    path.join(xdgConfig, 'brexcode'),
    path.join(xdgData, 'brexcode', 'state'),
    path.join(xdgCache, 'brexcode')
  );
}

function buildPaths(configDir: string, stateDir: string, cacheDir: string): BrexCodePaths {
  return {
    configDir,
    stateDir,
    cacheDir,
    databasePath: path.join(stateDir, 'brexcode.db'),
    indexesDir: path.join(stateDir, 'indexes'),
    logsDir: path.join(stateDir, 'logs'),
    embeddingsDir: path.join(cacheDir, 'embeddings'),
    settingsPath: path.join(configDir, 'settings.json'),
    keybindingsPath: path.join(configDir, 'keybindings.json'),
  };
}

export function ensureBrexCodeDirectories(paths: BrexCodePaths): void {
  for (const dir of [
    paths.configDir,
    paths.stateDir,
    paths.cacheDir,
    paths.indexesDir,
    paths.logsDir,
    paths.embeddingsDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export interface SecretResolver {
  resolve(credentialRef: string): Promise<string | undefined>;
  has?(credentialRef: string): Promise<boolean>;
}

export interface CredentialVaultBackend {
  setSecret(credentialRef: string, value: string): Promise<void>;
  getSecret(credentialRef: string): Promise<string | undefined>;
  deleteSecret(credentialRef: string): Promise<boolean>;
  hasSecret(credentialRef: string): Promise<boolean>;
}

export interface OsCredentialStoreOptions {
  stateDir?: string;
  platform?: NodeJS.Platform;
  /** Optional deterministic adapter for offline tests. */
  customAdapter?: {
    protect: (plaintext: string) => string;
    unprotect: (ciphertext: string) => string;
  };
}

const VALID_CREDENTIAL_REF = /^[A-Za-z0-9:._-]{1,128}$/;

export function normalizeCredentialRef(ref: string): string {
  const trimmed = ref.trim();
  if (!VALID_CREDENTIAL_REF.test(trimmed)) {
    throw new Error('Invalid credential reference format.');
  }
  return trimmed;
}

/**
 * OS-backed credential vault:
 * - Windows: encrypts a secret map via Windows DPAPI CurrentUser (`ProtectedData`), passing
 *   secret data over stdin so credentials never appear on process command lines.
 * - Linux: stores credentials per key in `libsecret` (`secret-tool`), failing cleanly when absent.
 */
export class OsSecureCredentialStore implements CredentialVaultBackend {
  private readonly vaultFile: string;
  private readonly platform: NodeJS.Platform;
  private readonly customAdapter?: OsCredentialStoreOptions['customAdapter'];
  private cachedMap?: Record<string, string>;

  constructor(options: OsCredentialStoreOptions = {}) {
    const paths = resolveBrexCodePaths();
    const stateDir = options.stateDir || paths.stateDir;
    fs.mkdirSync(stateDir, { recursive: true });
    this.vaultFile = path.join(stateDir, 'credentials.dpapi');
    this.platform = options.platform ?? process.platform;
    this.customAdapter = options.customAdapter;
  }

  async setSecret(credentialRef: string, value: string): Promise<void> {
    const key = normalizeCredentialRef(credentialRef);
    if (!value) {
      throw new Error('Credential secret cannot be empty.');
    }

    if (!this.customAdapter && this.platform === 'linux') {
      const res = spawnSync(
        'secret-tool',
        ['store', '--label=BrexCode Credential', 'application', 'brexcode', 'ref', key],
        { input: value, encoding: 'utf8' }
      );
      if (res.status !== 0) {
        throw new Error(`secret-tool store failed: ${(res.stderr || '').trim() || 'secret service unavailable'}`);
      }
      return;
    }

    const secrets = this.readVaultMap();
    secrets[key] = value;
    this.writeVaultMap(secrets);
  }

  async getSecret(credentialRef: string): Promise<string | undefined> {
    const key = normalizeCredentialRef(credentialRef);
    if (!this.customAdapter && this.platform === 'linux') {
      const res = spawnSync('secret-tool', ['lookup', 'application', 'brexcode', 'ref', key], {
        encoding: 'utf8',
      });
      if (res.status === 0 && res.stdout) {
        return res.stdout.replace(/[\r\n]+$/, '');
      }
      return undefined;
    }

    const secrets = this.readVaultMap();
    return secrets[key];
  }

  async deleteSecret(credentialRef: string): Promise<boolean> {
    const key = normalizeCredentialRef(credentialRef);
    if (!this.customAdapter && this.platform === 'linux') {
      const res = spawnSync('secret-tool', ['clear', 'application', 'brexcode', 'ref', key], {
        encoding: 'utf8',
      });
      return res.status === 0;
    }

    const secrets = this.readVaultMap();
    if (!(key in secrets)) return false;
    delete secrets[key];
    this.writeVaultMap(secrets);
    return true;
  }

  async hasSecret(credentialRef: string): Promise<boolean> {
    const val = await this.getSecret(credentialRef);
    return typeof val === 'string' && val.length > 0;
  }

  private readVaultMap(): Record<string, string> {
    if (this.cachedMap) {
      return { ...this.cachedMap };
    }
    if (!fs.existsSync(this.vaultFile)) {
      this.cachedMap = {};
      return {};
    }
    const encoded = fs.readFileSync(this.vaultFile, 'utf8').trim();
    if (!encoded) {
      this.cachedMap = {};
      return {};
    }

    const plaintext = this.customAdapter
      ? this.customAdapter.unprotect(encoded)
      : dpapiUnprotect(encoded);
    if (!plaintext) {
      this.cachedMap = {};
      return {};
    }
    const parsed = JSON.parse(plaintext) as unknown;
    const map = parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    this.cachedMap = { ...map };
    return { ...map };
  }

  private writeVaultMap(map: Record<string, string>): void {
    this.cachedMap = { ...map };
    const json = JSON.stringify(map);
    const protectedText = this.customAdapter ? this.customAdapter.protect(json) : dpapiProtect(json);
    fs.mkdirSync(path.dirname(this.vaultFile), { recursive: true });
    fs.writeFileSync(this.vaultFile, protectedText, { encoding: 'utf8', mode: 0o600 });
  }
}

function dpapiProtect(plaintext: string): string {
  const b64 = Buffer.from(plaintext, 'utf8').toString('base64');
  const script = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Security',
    '$rawB64 = [Console]::In.ReadToEnd().Trim()',
    '$bytes = [Convert]::FromBase64String($rawB64)',
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($enc))',
  ].join('; ');
  const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: b64,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`Windows DPAPI protect failed: ${(res.stderr || '').trim()}`);
  }
  return res.stdout.trim();
}

function dpapiUnprotect(ciphertextBase64: string): string {
  const script = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Security',
    '$encB64 = [Console]::In.ReadToEnd().Trim()',
    '$enc = [Convert]::FromBase64String($encB64)',
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($enc, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($dec))',
  ].join('; ');
  const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: ciphertextBase64,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`Windows DPAPI unprotect failed: ${(res.stderr || '').trim()}`);
  }
  return Buffer.from(res.stdout.trim(), 'base64').toString('utf8');
}

/**
 * Validates model endpoint URLs and ensures local models remain scoped safely.
 */
export function validateEndpointUrl(rawUrl: string, isLocal: boolean): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported model URL protocol "${parsed.protocol}". Expected http: or https:.`);
  }
  if (isLocal) {
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
    if (!isLoopback) {
      throw new Error(`Local model endpoint must target loopback (localhost/127.0.0.1), received "${host}".`);
    }
  }
  return parsed;
}

/**
 * Resolves opaque credential references (`env:OPENAI_API_KEY`, `os:openai`) or delegates to an
 * OS-keychain backend without ever embedding secrets inside SQLite or prompts.
 */
export class CompositeSecretResolver implements SecretResolver {
  private readonly memorySecrets = new Map<string, string>();

  constructor(
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly osStore?: CredentialVaultBackend
  ) {}

  setVolatile(credentialRef: string, value: string): void {
    this.memorySecrets.set(credentialRef, value);
  }

  async resolve(credentialRef: string): Promise<string | undefined> {
    if (!credentialRef) return undefined;
    if (this.memorySecrets.has(credentialRef)) {
      return this.memorySecrets.get(credentialRef);
    }
    if (credentialRef.startsWith('env:')) {
      const envName = credentialRef.slice('env:'.length).trim();
      const val = envName ? this.env[envName] : undefined;
      if (val) return val;
    }
    if (this.osStore) {
      const stored = await this.osStore.getSecret(credentialRef);
      if (stored) return stored;
    }
    return undefined;
  }

  async has(credentialRef: string): Promise<boolean> {
    const resolved = await this.resolve(credentialRef);
    return typeof resolved === 'string' && resolved.length > 0;
  }
}

export interface BrexCodeSettings {
  localOnlyMode: boolean;
  maxContextTokens: number;
  maxConcurrentRequests: number;
  defaultToolPolicies: Record<string, PermissionPolicy>;
  aiEnginePort: number;
}

export const DEFAULT_SETTINGS: BrexCodeSettings = {
  localOnlyMode: false,
  maxContextTokens: 32000,
  maxConcurrentRequests: 2,
  aiEnginePort: 4389,
  defaultToolPolicies: {
    read_file: 'allow',
    list_files: 'allow',
    search_code: 'allow',
    find_symbol: 'allow',
    git_diff: 'allow',
    get_diagnostics: 'allow',
    apply_patch: 'review',
    write_file: 'review',
    run_tests: 'ask',
    run_command: 'ask',
  },
};

export const MANDATORY_SECRET_IGNORE_PATTERNS = [
  '.git',
  'node_modules',
  'dist',
  'out',
  'build',
  'target',
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  '*.pfx',
  '*.p12',
  '*.db',
  '*.db-wal',
  '*.db-shm',
];

export interface IgnoreMatcher {
  isIgnored(relativePath: string): boolean;
  patterns: string[];
}

export function loadWorkspaceIgnoreMatcher(workspaceRoot: string): IgnoreMatcher {
  const rawPatterns = [...MANDATORY_SECRET_IGNORE_PATTERNS];
  for (const ignoreFile of ['.gitignore', '.brexcodeignore']) {
    const full = path.join(workspaceRoot, ignoreFile);
    if (fs.existsSync(full)) {
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
        rawPatterns.push(trimmed);
      }
    }
  }

  const normalizedPatterns = Array.from(new Set(rawPatterns));
  const matchers = normalizedPatterns.map(compilePattern);

  return {
    patterns: normalizedPatterns,
    isIgnored(relativePath: string): boolean {
      const unixPath = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!unixPath) return false;
      const segments = unixPath.split('/');
      const basename = segments[segments.length - 1] ?? '';
      return matchers.some((m) => m(unixPath, segments, basename));
    },
  };
}

function compilePattern(pattern: string): (unixPath: string, segments: string[], basename: string) => boolean {
  const clean = pattern.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!clean) return () => false;

  // Simple wildcard regex for filenames or nested paths
  const regexSource = clean
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*');
  const fullRegex = new RegExp(`^${regexSource}$`);
  const segmentRegex = new RegExp(`^${regexSource}$`);

  return (unixPath, segments, basename) => {
    if (clean.includes('/')) {
      return fullRegex.test(unixPath) || unixPath.startsWith(`${clean}/`);
    }
    if (segmentRegex.test(basename)) return true;
    return segments.some((seg) => segmentRegex.test(seg));
  };
}
