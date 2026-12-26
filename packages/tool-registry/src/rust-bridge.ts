import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface RustSearchHit {
  relativePath: string;
  lineNumber: number;
  lineText: string;
}

export interface RustCommandCheck {
  risk: 'low' | 'medium' | 'high';
  requiresApproval: boolean;
  reasons: string[];
}

export function findRustCoreBinary(searchStartDir = process.cwd()): string | undefined {
  const override = process.env.BREXCODE_RUST_CORE_BIN?.trim();
  if (override && fs.existsSync(override)) {
    return override;
  }

  const exeName = process.platform === 'win32' ? 'brexcode-core.exe' : 'brexcode-core';
  let current = path.resolve(searchStartDir);
  for (let i = 0; i < 6; i += 1) {
    for (const profile of ['release', 'debug']) {
      const candidate = path.join(current, 'target', profile, exeName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}

/**
 * Typed bridge to the compiled `brexcode-core` Rust worker binary.
 * Returns `undefined` gracefully when the native binary has not been built yet.
 */
export class RustCoreClient {
  private readonly binaryPath?: string;

  constructor(binaryPath?: string) {
    this.binaryPath = binaryPath ?? findRustCoreBinary();
  }

  isAvailable(): boolean {
    return Boolean(this.binaryPath && fs.existsSync(this.binaryPath));
  }

  getBinaryPath(): string | undefined {
    return this.binaryPath;
  }

  private execJson<T>(args: string[], timeoutMs = 8000): T | undefined {
    if (!this.binaryPath || !fs.existsSync(this.binaryPath)) {
      return undefined;
    }
    try {
      const stdout = execFileSync(this.binaryPath, args, {
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
      });
      return JSON.parse(stdout) as T;
    } catch {
      return undefined;
    }
  }

  walkWorkspace(workspaceRoot: string): string[] | undefined {
    const res = this.execJson<{ files?: string[] }>(['walk', workspaceRoot]);
    return res?.files;
  }

  searchWorkspace(workspaceRoot: string, query: string, limit = 20): RustSearchHit[] | undefined {
    const res = this.execJson<{ hits?: RustSearchHit[] }>(['search', workspaceRoot, query, String(limit)]);
    return res?.hits;
  }

  gitStatus(workspaceRoot: string): string | undefined {
    const res = this.execJson<{ status?: string }>(['git-status', workspaceRoot]);
    return res?.status;
  }

  gitDiff(workspaceRoot: string, staged = false): string | undefined {
    const args = staged ? ['git-diff', workspaceRoot, '--staged'] : ['git-diff', workspaceRoot];
    const res = this.execJson<{ diff?: string }>(args);
    return res?.diff;
  }

  checkCommand(command: string): RustCommandCheck | undefined {
    return this.execJson<RustCommandCheck>(['check-command', command], 3000);
  }
}
