import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  PermissionPolicy,
  ProposedPatch,
  ToolCallRequest,
  ToolCallResult,
  ToolDefinition,
} from '@brexcode/shared-types';
import { RustCoreClient } from './rust-bridge.js';

export * from './rust-bridge.js';

export interface ToolAuditEntry {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
  policy: PermissionPolicy;
  approved: boolean;
  ok: boolean;
  durationMs: number;
  timestamp: string;
  error?: string;
}

export interface ToolExecutionContext {
  workspaceRoot: string;
  policies?: Partial<Record<string, PermissionPolicy>>;
  approvedCallIds?: Set<string>;
  onAudit?: (entry: ToolAuditEntry) => void;
  onPatchProposed?: (patch: ProposedPatch) => void;
  applyWritesImmediately?: boolean;
  searchHandler?: (query: string, limit?: number) => Promise<string>;
  symbolHandler?: (symbol: string) => Promise<string>;
  diagnosticsHandler?: (relativePath?: string) => Promise<string>;
  externalTools?: ToolDefinition[];
  externalToolExecutor?: (call: ToolCallRequest, approved: boolean) => Promise<ToolCallResult>;
  rustClient?: RustCoreClient;
}

const SECRET_FILE_PATTERNS = [/^\.env($|\.)/i, /\.(pem|key|pfx|p12)$/i];

export function isSecretRelativePath(relativePath: string): boolean {
  const base = path.basename(relativePath);
  return SECRET_FILE_PATTERNS.some((rx) => rx.test(base));
}

/**
 * Resolves `targetPath` strictly inside `workspaceRoot`, verifying realpath
 * boundaries even when the final file does not yet exist.
 */
export function resolveWorkspacePath(workspaceRoot: string, targetPath: string): {
  absolutePath: string;
  relativePath: string;
} {
  if (!targetPath || typeof targetPath !== 'string') {
    throw new Error('Path must be a non-empty string.');
  }
  const canonicalRoot = fs.realpathSync(workspaceRoot);
  const candidate = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(canonicalRoot, targetPath);

  const existingAncestor = findNearestExistingAncestor(candidate);
  const canonicalAncestor = fs.realpathSync(existingAncestor);
  const relativeFromExisting = path.relative(existingAncestor, candidate);
  const resolvedCandidate = path.resolve(canonicalAncestor, relativeFromExisting);
  const relToRoot = path.relative(canonicalRoot, resolvedCandidate);

  if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
    throw new Error(`Access denied: path "${targetPath}" escapes workspace root.`);
  }

  return {
    absolutePath: resolvedCandidate,
    relativePath: relToRoot.replace(/\\/g, '/') || '.',
  };
}

function findNearestExistingAncestor(target: string): string {
  let current = target;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(`No existing ancestor directory for path "${target}".`);
    }
    current = parent;
  }
  return current;
}

export interface CommandClassification {
  risk: 'low' | 'medium' | 'high';
  reasons: string[];
  requiresApproval: boolean;
}

export function classifyShellCommand(command: string): CommandClassification {
  const reasons: string[] = [];
  const lower = command.toLowerCase();

  const highRiskRules: Array<[RegExp, string]> = [
    [/\brm\s+-rf?\b|\brmdir\s+\/s|\bremove-item\b.*-recurse/, 'recursive deletion'],
    [/\bgit\s+reset\s+--hard\b|\bgit\s+clean\s+-f|\bgit\s+push\s+.*--force/, 'destructive git operation'],
    [/\b(format|mkfs|dd|shutdown|reboot|reg\s+delete)\b/, 'system-level destructive command'],
    [/[;&|`$<>]/, 'shell chaining or redirection'],
  ];

  const mediumRiskRules: Array<[RegExp, string]> = [
    [/\b(npm|pnpm|yarn|pip|cargo|apt|winget|choco)\s+(install|add|uninstall|remove)\b/, 'package installation or removal'],
    [/\b(curl|wget|invoke-webrequest|iwr|irm)\b/, 'network download'],
  ];

  let risk: 'low' | 'medium' | 'high' = 'low';
  for (const [rx, reason] of highRiskRules) {
    if (rx.test(lower)) {
      risk = 'high';
      reasons.push(reason);
    }
  }
  for (const [rx, reason] of mediumRiskRules) {
    if (rx.test(lower)) {
      if (risk === 'low') risk = 'medium';
      reasons.push(reason);
    }
  }

  return {
    risk,
    reasons,
    requiresApproval: risk !== 'low',
  };
}

export function createUnifiedDiff(relativePath: string, original: string, updated: string): string {
  const origLines = original.split(/\r?\n/);
  const nextLines = updated.split(/\r?\n/);
  const header = [`--- a/${relativePath}`, `+++ b/${relativePath}`, `@@ -1,${origLines.length} +1,${nextLines.length} @@`];
  const body: string[] = [];

  const maxLen = Math.max(origLines.length, nextLines.length);
  for (let i = 0; i < maxLen; i += 1) {
    const o = origLines[i];
    const n = nextLines[i];
    if (o === n) {
      if (o !== undefined) body.push(` ${o}`);
    } else {
      if (o !== undefined) body.push(`-${o}`);
      if (n !== undefined) body.push(`+${n}`);
    }
  }
  return [...header, ...body].join('\n');
}

export const BUILTIN_TOOLS: ToolDefinition[] = [
  {
    name: 'read_file',
    description: 'Read a file inside the workspace (secrets excluded).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative or workspace-scoped file path' },
        startLine: { type: 'number', description: '1-based start line' },
        endLine: { type: 'number', description: '1-based end line' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 5000,
    maxOutputBytes: 65536,
  },
  {
    name: 'list_files',
    description: 'List files inside a workspace directory.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative directory path (defaults to ".")' },
        maxDepth: { type: 'number', description: 'Maximum directory depth' },
      },
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 5000,
    maxOutputBytes: 32768,
  },
  {
    name: 'write_file',
    description: 'Propose or write a file inside the workspace with diff review.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
    defaultPolicy: 'review',
    timeoutMs: 5000,
    maxOutputBytes: 16384,
  },
  {
    name: 'apply_patch',
    description: 'Apply an exact string replacement patch to a workspace file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        search: { type: 'string' },
        replace: { type: 'string' },
      },
      required: ['path', 'search', 'replace'],
      additionalProperties: false,
    },
    defaultPolicy: 'review',
    timeoutMs: 5000,
    maxOutputBytes: 16384,
  },
  {
    name: 'search_code',
    description: 'Search indexed or workspace files for matching text.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 8000,
    maxOutputBytes: 32768,
  },
  {
    name: 'find_symbol',
    description: 'Find functions, classes, or symbols in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        symbol: { type: 'string' },
      },
      required: ['symbol'],
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 8000,
    maxOutputBytes: 32768,
  },
  {
    name: 'git_diff',
    description: 'Inspect current Git status or unified diff in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        staged: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 8000,
    maxOutputBytes: 65536,
  },
  {
    name: 'get_diagnostics',
    description: 'Retrieve IDE diagnostics and TypeScript/Rust compiler errors in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Optional relative file path filter' },
      },
      additionalProperties: false,
    },
    defaultPolicy: 'allow',
    timeoutMs: 30000,
    maxOutputBytes: 32768,
  },
  {
    name: 'run_tests',
    description: 'Run the workspace test command subject to permission policy.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Optional test command override, defaults to pnpm test' },
      },
      additionalProperties: false,
    },
    defaultPolicy: 'ask',
    timeoutMs: 120000,
    maxOutputBytes: 65536,
  },
  {
    name: 'run_command',
    description: 'Execute a terminal command inside the workspace after policy verification.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
      },
      required: ['command'],
      additionalProperties: false,
    },
    defaultPolicy: 'ask',
    timeoutMs: 60000,
    maxOutputBytes: 65536,
  },
];

export class ToolRegistry {
  private readonly definitions = new Map<string, ToolDefinition>();

  constructor(tools: ToolDefinition[] = BUILTIN_TOOLS) {
    for (const tool of tools) {
      this.definitions.set(tool.name, tool);
    }
  }

  listDefinitions(): ToolDefinition[] {
    return Array.from(this.definitions.values());
  }

  getDefinition(name: string): ToolDefinition | undefined {
    return this.definitions.get(name);
  }

  async execute(call: ToolCallRequest, ctx: ToolExecutionContext): Promise<ToolCallResult> {
    const started = Date.now();
    const def =
      this.definitions.get(call.name) ??
      ctx.externalTools?.find((t) => t.name === call.name);
    if (!def) {
      return {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        output: `Unknown tool: ${call.name}`,
      };
    }

    const policy = ctx.policies?.[call.name] ?? def.defaultPolicy;
    const isApproved = ctx.approvedCallIds?.has(call.id) ?? false;

    if (policy === 'deny') {
      const res: ToolCallResult = {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        output: `Tool "${call.name}" is denied by security policy.`,
      };
      this.recordAudit(ctx, call, policy, false, res, started);
      return res;
    }

    if (policy === 'ask' && !isApproved) {
      const res: ToolCallResult = {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        requiresApproval: true,
        output: `Approval required before running tool "${call.name}".`,
      };
      this.recordAudit(ctx, call, policy, false, res, started);
      return res;
    }

    if (!this.definitions.has(call.name) && ctx.externalToolExecutor) {
      const res = await ctx.externalToolExecutor(call, isApproved);
      this.recordAudit(ctx, call, policy, isApproved, res, started, res.ok ? undefined : res.output);
      return res;
    }

    try {
      const rawOutput = await this.dispatch(call, def, policy, isApproved, ctx);
      const { text, truncated } = truncateUtf8(rawOutput, def.maxOutputBytes);
      const res: ToolCallResult = {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: text,
        truncated,
        durationMs: Date.now() - started,
      };
      this.recordAudit(ctx, call, policy, true, res, started);
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const res: ToolCallResult = {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        output: message,
        durationMs: Date.now() - started,
        requiresApproval: message.startsWith('APPROVAL_REQUIRED:'),
      };
      this.recordAudit(ctx, call, policy, isApproved, res, started, message);
      return res;
    }
  }

  private async dispatch(
    call: ToolCallRequest,
    def: ToolDefinition,
    policy: PermissionPolicy,
    isApproved: boolean,
    ctx: ToolExecutionContext
  ): Promise<string> {
    const args = call.arguments;
    switch (call.name) {
      case 'read_file': {
        const target = String(args.path ?? '');
        const resolved = resolveWorkspacePath(ctx.workspaceRoot, target);
        if (isSecretRelativePath(resolved.relativePath)) {
          throw new Error(`Access denied: credential/secret file "${resolved.relativePath}" cannot be read.`);
        }
        const content = fs.readFileSync(resolved.absolutePath, 'utf8');
        const lines = content.split(/\r?\n/);
        const start = Math.max(1, Number(args.startLine ?? 1));
        const end = Math.min(lines.length, Number(args.endLine ?? lines.length));
        return lines
          .slice(start - 1, end)
          .map((line, idx) => `${start + idx}: ${line}`)
          .join('\n');
      }

      case 'list_files': {
        const rel = String(args.path ?? '.');
        const resolved = resolveWorkspacePath(ctx.workspaceRoot, rel);
        const maxDepth = Math.max(1, Math.min(6, Number(args.maxDepth ?? 3)));
        const entries: string[] = [];
        walkDir(resolved.absolutePath, ctx.workspaceRoot, 0, maxDepth, entries);
        return entries.join('\n') || '(empty)';
      }

      case 'write_file': {
        const target = String(args.path ?? '');
        const nextContent = String(args.content ?? '');
        const resolved = resolveWorkspacePath(ctx.workspaceRoot, target);
        if (isSecretRelativePath(resolved.relativePath)) {
          throw new Error(`Access denied: refusing to modify secret file "${resolved.relativePath}".`);
        }
        const originalContent = fs.existsSync(resolved.absolutePath)
          ? fs.readFileSync(resolved.absolutePath, 'utf8')
          : '';
        const shouldApply = policy === 'allow' || isApproved || Boolean(ctx.applyWritesImmediately);
        const patch: ProposedPatch = {
          id: randomUUID(),
          relativePath: resolved.relativePath,
          originalContent,
          proposedContent: nextContent,
          unifiedDiff: createUnifiedDiff(resolved.relativePath, originalContent, nextContent),
          state: shouldApply ? 'applied' : 'generated',
        };
        if (shouldApply) {
          fs.mkdirSync(path.dirname(resolved.absolutePath), { recursive: true });
          fs.writeFileSync(resolved.absolutePath, nextContent, 'utf8');
        }
        ctx.onPatchProposed?.(patch);
        return JSON.stringify({ patchId: patch.id, state: patch.state, relativePath: patch.relativePath, unifiedDiff: patch.unifiedDiff });
      }

      case 'apply_patch': {
        const target = String(args.path ?? '');
        const search = String(args.search ?? '');
        const replace = String(args.replace ?? '');
        const resolved = resolveWorkspacePath(ctx.workspaceRoot, target);
        if (isSecretRelativePath(resolved.relativePath)) {
          throw new Error(`Access denied: refusing to patch secret file "${resolved.relativePath}".`);
        }
        const originalContent = fs.readFileSync(resolved.absolutePath, 'utf8');
        if (!originalContent.includes(search)) {
          throw new Error(`Target snippet not found in ${resolved.relativePath}.`);
        }
        const nextContent = originalContent.replace(search, replace);
        const shouldApply = policy === 'allow' || isApproved || Boolean(ctx.applyWritesImmediately);
        const patch: ProposedPatch = {
          id: randomUUID(),
          relativePath: resolved.relativePath,
          originalContent,
          proposedContent: nextContent,
          unifiedDiff: createUnifiedDiff(resolved.relativePath, originalContent, nextContent),
          state: shouldApply ? 'applied' : 'generated',
        };
        if (shouldApply) {
          fs.writeFileSync(resolved.absolutePath, nextContent, 'utf8');
        }
        ctx.onPatchProposed?.(patch);
        return JSON.stringify({ patchId: patch.id, state: patch.state, relativePath: patch.relativePath, unifiedDiff: patch.unifiedDiff });
      }

      case 'search_code': {
        const query = String(args.query ?? '');
        const limit = Number(args.limit ?? 20);
        if (ctx.searchHandler) {
          return ctx.searchHandler(query, limit);
        }
        const rustHits = ctx.rustClient?.searchWorkspace(ctx.workspaceRoot, query, limit);
        if (rustHits) {
          return rustHits.length > 0
            ? rustHits.map((h) => `${h.relativePath}:${h.lineNumber}: ${h.lineText}`).join('\n')
            : 'No matches found.';
        }
        return simpleWorkspaceSearch(ctx.workspaceRoot, query, limit);
      }

      case 'find_symbol': {
        const symbol = String(args.symbol ?? '');
        if (ctx.symbolHandler) {
          return ctx.symbolHandler(symbol);
        }
        return simpleWorkspaceSearch(ctx.workspaceRoot, symbol, 20);
      }

      case 'git_diff': {
        const staged = Boolean(args.staged);
        const rustDiff = ctx.rustClient?.gitDiff(ctx.workspaceRoot, staged);
        if (rustDiff !== undefined) {
          return rustDiff.trim() || '(no output)';
        }
        return runGuardedSubprocess(
          'git',
          staged ? ['diff', '--cached'] : ['diff'],
          ctx.workspaceRoot,
          def.timeoutMs
        );
      }

      case 'get_diagnostics': {
        const targetPath = args.path ? resolveWorkspacePath(ctx.workspaceRoot, String(args.path)).relativePath : undefined;
        const outputs: string[] = [];
        if (ctx.diagnosticsHandler) {
          const ideDiags = await ctx.diagnosticsHandler(targetPath);
          if (ideDiags.trim()) outputs.push(ideDiags.trim());
        }
        const compilerDiags = await collectCompilerDiagnostics(ctx.workspaceRoot, def.timeoutMs);
        if (compilerDiags.trim()) outputs.push(compilerDiags.trim());
        return outputs.join('\n') || 'No errors or compiler diagnostics found.';
      }

      case 'run_tests': {
        const command = String(args.command ?? 'pnpm test');
        const check = classifyShellCommand(command);
        if (check.requiresApproval && !isApproved) {
          throw new Error(`APPROVAL_REQUIRED: ${check.reasons.join(', ')}`);
        }
        return runShellWithPolicy(command, ctx.workspaceRoot, def.timeoutMs);
      }

      case 'run_command': {
        const command = String(args.command ?? '');
        if (!command.trim()) throw new Error('Command cannot be empty.');
        const check = classifyShellCommand(command);
        if (check.requiresApproval && !isApproved) {
          throw new Error(`APPROVAL_REQUIRED: ${check.reasons.join(', ')}`);
        }
        return runShellWithPolicy(command, ctx.workspaceRoot, def.timeoutMs);
      }

      default:
        throw new Error(`Unsupported tool "${call.name}".`);
    }
  }

  private recordAudit(
    ctx: ToolExecutionContext,
    call: ToolCallRequest,
    policy: PermissionPolicy,
    approved: boolean,
    result: ToolCallResult,
    started: number,
    error?: string
  ): void {
    ctx.onAudit?.({
      id: randomUUID(),
      toolName: call.name,
      arguments: call.arguments,
      policy,
      approved,
      ok: result.ok,
      durationMs: Date.now() - started,
      timestamp: new Date().toISOString(),
      error,
    });
  }
}

function walkDir(dir: string, root: string, depth: number, maxDepth: number, out: string[]): void {
  if (depth > maxDepth || out.length >= 250) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'target') continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).replace(/\\/g, '/');
    out.push(entry.isDirectory() ? `${rel}/` : rel);
    if (entry.isDirectory() && depth < maxDepth) {
      walkDir(full, root, depth + 1, maxDepth, out);
    }
  }
}

function simpleWorkspaceSearch(root: string, query: string, limit: number): string {
  const results: string[] = [];
  const lowerQuery = query.toLowerCase();
  const stack = [root];

  while (stack.length > 0 && results.length < limit) {
    const dir = stack.pop()!;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'target' || entry.name === 'dist') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        const rel = path.relative(root, full).replace(/\\/g, '/');
        if (isSecretRelativePath(rel)) continue;
        try {
          const text = fs.readFileSync(full, 'utf8');
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i += 1) {
            if ((lines[i] ?? '').toLowerCase().includes(lowerQuery)) {
              results.push(`${rel}:${i + 1}: ${lines[i]!.trim()}`);
              if (results.length >= limit) break;
            }
          }
        } catch {
          // Ignore binary/unreadable files
        }
      }
    }
  }

  return results.join('\n') || 'No matches found.';
}

async function runGuardedSubprocess(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      env: sanitizedEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Command timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
      if (code !== 0) {
        reject(new Error(`Command exited with ${code}: ${combined}`));
      } else {
        resolve(combined || '(no output)');
      }
    });
  });
}

async function collectCompilerDiagnostics(workspaceRoot: string, timeoutMs: number): Promise<string> {
  const reports: string[] = [];
  if (fs.existsSync(path.join(workspaceRoot, 'tsconfig.json'))) {
    const localTsc = findLocalBinary(workspaceRoot, process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
    if (localTsc) {
      const res = await runCaptureSubprocess(localTsc, ['--noEmit', '--pretty', 'false'], workspaceRoot, timeoutMs);
      const output = [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join('\n');
      reports.push(output ? `[TypeScript diagnostics]\n${output}` : '[TypeScript diagnostics] 0 errors');
    }
  }
  if (fs.existsSync(path.join(workspaceRoot, 'Cargo.toml'))) {
    const res = await runCaptureSubprocess('cargo', ['check', '--message-format=short'], workspaceRoot, timeoutMs);
    const output = [res.stdout.trim(), res.stderr.trim()].filter(Boolean).join('\n');
    if (res.code !== 0 && output) {
      reports.push(`[Rust cargo check diagnostics]\n${output}`);
    } else if (res.code === 0) {
      reports.push('[Rust cargo check] 0 errors');
    }
  }
  return reports.join('\n\n');
}

function findLocalBinary(startDir: string, binName: string): string | undefined {
  let current = path.resolve(startDir);
  for (let i = 0; i < 6; i += 1) {
    const candidate = path.join(current, 'node_modules', '.bin', binName);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}

async function runCaptureSubprocess(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs: number
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(executable, args, {
      cwd,
      env: sanitizedEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32' && executable.endsWith('.cmd'),
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: -1, stdout, stderr: `${stderr}\nTimed out after ${timeoutMs}ms` });
    }, timeoutMs);

    child.stdout.on('data', (c) => {
      stdout += c.toString();
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

async function runShellWithPolicy(command: string, cwd: string, timeoutMs: number): Promise<string> {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'cmd.exe' : 'sh';
  const args = isWin ? ['/d', '/s', '/c', command] : ['-c', command];
  return runGuardedSubprocess(exe, args, cwd, timeoutMs);
}

function sanitizedEnv(): NodeJS.ProcessEnv {
  const safe: NodeJS.ProcessEnv = {};
  for (const key of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'TEMP', 'TMP', 'SystemRoot', 'LANG', 'LC_ALL']) {
    if (process.env[key]) safe[key] = process.env[key];
  }
  return safe;
}

function truncateUtf8(input: string, maxBytes: number): { text: string; truncated: boolean } {
  const buf = Buffer.from(input, 'utf8');
  if (buf.byteLength <= maxBytes) {
    return { text: input, truncated: false };
  }
  return {
    text: buf.subarray(0, maxBytes).toString('utf8') + '\n...[truncated]',
    truncated: true,
  };
}
