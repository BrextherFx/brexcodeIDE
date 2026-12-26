import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyShellCommand,
  resolveWorkspacePath,
  RustCoreClient,
  ToolRegistry,
} from './index.js';

describe('tool-registry security & patch lifecycle', () => {
  it('blocks path traversal and secret files', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-tool-'));
    try {
      fs.writeFileSync(path.join(tmp, '.env'), 'SECRET=123\n');
      fs.writeFileSync(path.join(tmp, 'hello.ts'), 'export const x = 1;\n');

      expect(() => resolveWorkspacePath(tmp, '../outside.txt')).toThrow(/escapes workspace root/i);

      const registry = new ToolRegistry();
      const secretRead = await registry.execute(
        { id: 'c1', name: 'read_file', arguments: { path: '.env' } },
        { workspaceRoot: tmp }
      );
      expect(secretRead.ok).toBe(false);
      expect(secretRead.output).toMatch(/Access denied/i);

      const okRead = await registry.execute(
        { id: 'c2', name: 'read_file', arguments: { path: 'hello.ts' } },
        { workspaceRoot: tmp }
      );
      expect(okRead.ok).toBe(true);
      expect(okRead.output).toContain('1: export const x = 1;');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('classifies destructive/install shell commands and gates unapproved run_command', async () => {
    expect(classifyShellCommand('rm -rf ./src').risk).toBe('high');
    expect(classifyShellCommand('pnpm add express').risk).toBe('medium');
    expect(classifyShellCommand('pnpm test').risk).toBe('low');

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-cmd-'));
    try {
      const registry = new ToolRegistry();
      const blocked = await registry.execute(
        { id: 'cmd1', name: 'run_command', arguments: { command: 'echo hi' } },
        { workspaceRoot: tmp }
      );
      expect(blocked.ok).toBe(false);
      expect(blocked.requiresApproval).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('proposes reviewable patches without writing disk until approved', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-patch-'));
    try {
      const target = path.join(tmp, 'app.ts');
      fs.writeFileSync(target, 'export const a = 1;\n');

      const registry = new ToolRegistry();
      const patches: string[] = [];
      const res = await registry.execute(
        { id: 'p1', name: 'apply_patch', arguments: { path: 'app.ts', search: 'a = 1', replace: 'a = 2' } },
        { workspaceRoot: tmp, onPatchProposed: (p) => patches.push(p.state) }
      );
      expect(res.ok).toBe(true);
      expect(patches).toEqual(['generated']);
      expect(fs.readFileSync(target, 'utf8')).toBe('export const a = 1;\n');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('executes compiled Rust brexcode-core binary for workspace search and command risk assessment', async () => {
    const rust = new RustCoreClient(path.resolve(__dirname, '../../../'));
    // Note: findRustCoreBinary searches upwards from CWD automatically via default constructor
    const client = new RustCoreClient();
    expect(rust).toBeDefined();
    if (!client.isAvailable()) {
      return;
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-rust-bridge-'));
    try {
      fs.writeFileSync(path.join(tmp, 'auth.ts'), 'export function verifyRustBridge() { return 1; }\n');
      fs.writeFileSync(path.join(tmp, '.env'), 'SECRET=verifyRustBridge\n');

      const walked = client.walkWorkspace(tmp);
      expect(walked).toEqual(['auth.ts']);

      const hits = client.searchWorkspace(tmp, 'verifyRustBridge', 10);
      expect(hits).toHaveLength(1);
      expect(hits?.[0]?.relativePath).toBe('auth.ts');

      const assessment = client.checkCommand('git reset --hard HEAD');
      expect(assessment?.risk).toBe('high');
      expect(assessment?.requiresApproval).toBe(true);

      const registry = new ToolRegistry();
      const searchResult = await registry.execute(
        { id: 'rs1', name: 'search_code', arguments: { query: 'verifyRustBridge' } },
        { workspaceRoot: tmp, rustClient: client }
      );
      expect(searchResult.ok).toBe(true);
      expect(searchResult.output).toContain('auth.ts:1:');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('executes get_diagnostics using IDE diagnostics handler and compiler checks', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-diag-'));
    try {
      fs.writeFileSync(path.join(tmp, 'file.ts'), 'export const x = 1;\n');
      const registry = new ToolRegistry();
      const diag = await registry.execute(
        { id: 'd1', name: 'get_diagnostics', arguments: { path: 'file.ts' } },
        {
          workspaceRoot: tmp,
          diagnosticsHandler: async (p) => `[IDE] ${p}: unused variable warn`,
        }
      );
      expect(diag.ok).toBe(true);
      expect(diag.output).toContain('[IDE] file.ts: unused variable warn');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
