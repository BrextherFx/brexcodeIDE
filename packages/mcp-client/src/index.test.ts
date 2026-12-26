import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { McpClientRegistry } from './index.js';

describe('McpClientRegistry (stdio & http JSON-RPC)', () => {
  it('discovers tools over stdio, enforces ask permissions, executes approved calls, and disconnects cleanly', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-mcp-'));
    const serverScript = path.join(tmp, 'mock-mcp.mjs');
    fs.writeFileSync(
      serverScript,
      `
process.stdin.setEncoding('utf8');
let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk;
  const lines = buf.split(/\\r?\\n/);
  buf = lines.pop() || '';
  for (const line of lines) {
    if (!line.trim()) continue;
    const req = JSON.parse(line);
    if (req.method === 'initialize') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { capabilities: {} } }) + '\\n');
    } else if (req.method === 'tools/list') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: { tools: [{ name: 'echo', description: 'Echo input', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] }
      }) + '\\n');
    } else if (req.method === 'tools/call') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: { content: [{ type: 'text', text: 'mcp:' + req.params.arguments.text }] }
      }) + '\\n');
    }
  }
});
`,
      'utf8'
    );

    const registry = new McpClientRegistry();
    try {
      registry.registerServer({
        id: 'local_mock',
        name: 'Local Mock MCP',
        transport: 'stdio',
        command: process.execPath,
        args: [serverScript],
        enabled: true,
      });

      const discovered = await registry.discoverTools('local_mock');
      expect(discovered).toHaveLength(1);
      expect(discovered[0]?.definition.name).toBe('mcp_local_mock_echo');
      expect(discovered[0]?.definition.defaultPolicy).toBe('ask');

      // Blocked until approved
      const unapproved = await registry.callTool('mcp_local_mock_echo', { text: 'hi' });
      expect(unapproved.ok).toBe(false);
      expect(unapproved.requiresApproval).toBe(true);

      // Executed when approved
      const approved = await registry.callTool('mcp_local_mock_echo', { text: 'hi' }, { approved: true });
      expect(approved.ok).toBe(true);
      expect(approved.output).toBe('mcp:hi');
      expect(registry.listExecutionLogs()).toHaveLength(1);
    } finally {
      registry.disconnectAll();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('supports HTTP JSON-RPC discovery and tool invocation', async () => {
    const mockFetch: typeof fetch = async (_url, init) => {
      const req = JSON.parse(String(init?.body)) as { method: string; id: number; params?: { arguments?: { a?: number; b?: number } } };
      if (req.method === 'tools/list') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: req.id,
            result: { tools: [{ name: 'add', description: 'Add numbers' }] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: { content: [{ type: 'text', text: String((req.params?.arguments?.a ?? 0) + (req.params?.arguments?.b ?? 0)) }] },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const registry = new McpClientRegistry(mockFetch);
    registry.registerServer({
      id: 'http_math',
      name: 'HTTP Math',
      transport: 'http',
      url: 'http://127.0.0.1:9999/rpc',
      enabled: true,
      toolPolicies: { add: 'allow' },
    });

    await registry.discoverTools('http_math');
    const res = await registry.callTool('mcp_http_math_add', { a: 4, b: 5 });
    expect(res.ok).toBe(true);
    expect(res.output).toBe('9');
  });
});
