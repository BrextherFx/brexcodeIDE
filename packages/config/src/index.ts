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
}

/**
 * Resolves opaque credential references (`env:OPENAI_API_KEY`) or delegates to an
 * OS-keychain backend without ever embedding secrets inside SQLite or prompts.
 */
export class CompositeSecretResolver implements SecretResolver {
  private readonly memorySecrets = new Map<string, string>();

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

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
      return envName ? this.env[envName] : undefined;
    }
    return undefined;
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
