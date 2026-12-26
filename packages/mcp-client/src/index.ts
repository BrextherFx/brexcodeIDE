import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { PermissionPolicy, ToolCallResult, ToolDefinition } from '@brexcode/shared-types';

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
  timeoutMs?: number;
  toolPolicies?: Record<string, PermissionPolicy>;
}

export interface McpDiscoveredTool {
  serverId: string;
  rawName: string;
  definition: ToolDefinition;
}

export interface McpExecutionLog {
  id: string;
  serverId: string;
  toolName: string;
  ok: boolean;
  durationMs: number;
  error?: string;
  timestamp: string;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class StdioMcpConnection {
  private child?: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private buffer = '';
  private readonly pending = new Map<number, PendingRpc>();

  constructor(private readonly config: McpServerConfig) {}

  async connect(timeoutMs = 8000): Promise<void> {
    if (!this.config.command) {
      throw new Error(`MCP stdio server "${this.config.id}" is missing command.`);
    }
    this.child = spawn(this.config.command, this.config.args ?? [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: sanitizedMcpEnv(),
    });

    this.child.stdout.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as {
            id?: number;
            result?: unknown;
            error?: { message?: string; code?: number };
          };
          if (typeof msg.id === 'number') {
            const p = this.pending.get(msg.id);
            if (p) {
              clearTimeout(p.timer);
              this.pending.delete(msg.id);
              if (msg.error) {
                p.reject(new Error(msg.error.message || `MCP error ${msg.error.code ?? -1}`));
              } else {
                p.resolve(msg.result);
              }
            }
          }
        } catch {
          // Ignore malformed stdout line
        }
      }
    });

    this.child.on('exit', () => {
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(`MCP server "${this.config.id}" exited unexpectedly.`));
      }
      this.pending.clear();
    });

    await this.request(
      'initialize',
      {
        protocolVersion: '2024-11-05',
        clientInfo: { name: 'brexcode-ai', version: '0.1.0' },
        capabilities: {},
      },
      timeoutMs
    );
  }

  async request<T = unknown>(method: string, params: Record<string, unknown>, timeoutMs = 15_000): Promise<T> {
    if (!this.child || this.child.killed) {
      await this.connect(timeoutMs);
    }
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request "${method}" timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      });
      this.child!.stdin.write(payload);
    });
  }

  disconnect(): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('MCP server disconnected.'));
    }
    this.pending.clear();
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = undefined;
  }
}

function sanitizedMcpEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'SystemRoot', 'TEMP', 'TMP']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

/**
 * Manages registered MCP servers (stdio + HTTP JSON-RPC), validates tool schemas,
 * records execution logs, and enforces per-tool permission defaults (`ask` unless approved).
 */
export class McpClientRegistry {
  private readonly servers = new Map<string, McpServerConfig>();
  private readonly tools = new Map<string, McpDiscoveredTool[]>();
  private readonly stdioConnections = new Map<string, StdioMcpConnection>();
  private readonly logs: McpExecutionLog[] = [];

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  registerServer(config: McpServerConfig): void {
    this.servers.set(config.id, config);
  }

  unregisterServer(serverId: string): void {
    this.disconnectServer(serverId);
    this.tools.delete(serverId);
    this.servers.delete(serverId);
  }

  listServers(): McpServerConfig[] {
    return Array.from(this.servers.values());
  }

  listExecutionLogs(): McpExecutionLog[] {
    return [...this.logs];
  }

  async discoverTools(serverId: string): Promise<McpDiscoveredTool[]> {
    const server = this.servers.get(serverId);
    if (!server) {
      throw new Error(`Unknown MCP server "${serverId}".`);
    }
    if (!server.enabled) {
      throw new Error(`MCP server "${serverId}" is disabled.`);
    }

    const res = await this.rpcCall<{
      tools?: Array<{
        name: string;
        description?: string;
        inputSchema?: {
          type?: string;
          properties?: Record<string, { type: string; description?: string }>;
          required?: string[];
        };
      }>;
    }>(server, 'tools/list', {});

    const defs = (res.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description || `MCP tool ${t.name} from ${server.name}`,
      parameters: {
        type: 'object' as const,
        properties: t.inputSchema?.properties ?? {},
        required: t.inputSchema?.required,
        additionalProperties: false,
      },
      timeoutMs: server.timeoutMs ?? 15_000,
      maxOutputBytes: 32768,
    }));

    this.registerDiscoveredTools(serverId, defs);
    return this.tools.get(serverId) ?? [];
  }

  registerDiscoveredTools(serverId: string, definitions: Omit<ToolDefinition, 'defaultPolicy'>[]): void {
    const server = this.servers.get(serverId);
    if (!server) {
      throw new Error(`Unknown MCP server "${serverId}".`);
    }
    const entries: McpDiscoveredTool[] = definitions.map((def) => ({
      serverId,
      rawName: def.name,
      definition: {
        ...def,
        name: `mcp_${serverId}_${def.name}`,
        defaultPolicy: server.toolPolicies?.[def.name] ?? 'ask',
      },
    }));
    this.tools.set(serverId, entries);
  }

  listAllTools(): McpDiscoveredTool[] {
    return Array.from(this.tools.values()).flat();
  }

  async callTool(
    qualifiedOrRawToolName: string,
    args: Record<string, unknown>,
    options: { callId?: string; approved?: boolean; timeoutMs?: number } = {}
  ): Promise<ToolCallResult> {
    const callId = options.callId ?? randomUUID();
    const match = this.listAllTools().find(
      (t) => t.definition.name === qualifiedOrRawToolName || t.rawName === qualifiedOrRawToolName
    );
    if (!match) {
      return {
        toolCallId: callId,
        name: qualifiedOrRawToolName,
        ok: false,
        output: `Unknown MCP tool "${qualifiedOrRawToolName}".`,
      };
    }

    const server = this.servers.get(match.serverId);
    if (!server || !server.enabled) {
      return {
        toolCallId: callId,
        name: match.definition.name,
        ok: false,
        output: `MCP server "${match.serverId}" is disabled or unavailable.`,
      };
    }

    const policy = match.definition.defaultPolicy;
    if (policy === 'deny') {
      return {
        toolCallId: callId,
        name: match.definition.name,
        ok: false,
        output: `Permission denied by policy for MCP tool "${match.definition.name}".`,
      };
    }
    if ((policy === 'ask' || policy === 'review') && !options.approved) {
      return {
        toolCallId: callId,
        name: match.definition.name,
        ok: false,
        requiresApproval: true,
        output: `Approval required before running external MCP tool "${match.definition.name}" (server: ${server.name}).`,
      };
    }

    const started = Date.now();
    try {
      const result = await this.rpcCall<{
        content?: Array<{ type?: string; text?: string }>;
        isError?: boolean;
      }>(server, 'tools/call', { name: match.rawName, arguments: args }, options.timeoutMs);

      const text = (result.content ?? [])
        .map((c) => c.text ?? JSON.stringify(c))
        .join('\n')
        .slice(0, match.definition.maxOutputBytes);
      const ok = !result.isError;
      this.logs.push({
        id: callId,
        serverId: server.id,
        toolName: match.definition.name,
        ok,
        durationMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      });
      return {
        toolCallId: callId,
        name: match.definition.name,
        ok,
        output: text || '(empty MCP result)',
        durationMs: Date.now() - started,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logs.push({
        id: callId,
        serverId: server.id,
        toolName: match.definition.name,
        ok: false,
        error,
        durationMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      });
      return {
        toolCallId: callId,
        name: match.definition.name,
        ok: false,
        output: error,
        durationMs: Date.now() - started,
      };
    }
  }

  disconnectServer(serverId: string): void {
    const conn = this.stdioConnections.get(serverId);
    if (conn) {
      conn.disconnect();
      this.stdioConnections.delete(serverId);
    }
  }

  disconnectAll(): void {
    for (const id of Array.from(this.stdioConnections.keys())) {
      this.disconnectServer(id);
    }
  }

  private async rpcCall<T>(
    server: McpServerConfig,
    method: string,
    params: Record<string, unknown>,
    timeoutOverrideMs?: number
  ): Promise<T> {
    const timeoutMs = timeoutOverrideMs ?? server.timeoutMs ?? 15_000;
    if (server.transport === 'stdio') {
      let conn = this.stdioConnections.get(server.id);
      if (!conn) {
        conn = new StdioMcpConnection(server);
        await conn.connect(timeoutMs);
        this.stdioConnections.set(server.id, conn);
      }
      return conn.request<T>(method, params, timeoutMs);
    }

    if (!server.url) {
      throw new Error(`MCP http server "${server.id}" is missing url.`);
    }
    const res = await this.fetchImpl(server.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`MCP HTTP failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { result?: T; error?: { message?: string } };
    if (payload.error) {
      throw new Error(payload.error.message || 'MCP HTTP RPC error');
    }
    return payload.result as T;
  }
}
