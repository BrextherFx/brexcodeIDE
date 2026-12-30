import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAiEngineServer } from './index.js';

describe('ai-engine HTTP + NDJSON orchestration server', () => {
  it('indexes a workspace and streams agent responses over HTTP', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-eng-'));
    fs.writeFileSync(path.join(tmp, 'index.ts'), 'export function greet() { return "BrexCode"; }\n');

    const mockFetch: typeof fetch = async () => {
      const payload = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'Verified ' } }] })}\n\n`,
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'greet()' }, finish_reason: 'stop' }] })}\n\n`,
        'data: [DONE]\n\n',
      ].join('');
      return new Response(new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(payload));
          c.close();
        },
      }), { status: 200 });
    };

    const engine = await createAiEngineServer({ port: 0, dbPath: ':memory:', fetchImpl: mockFetch });
    try {
      const base = `http://127.0.0.1:${engine.port}`;
      const idxRes = await fetch(`${base}/workspaces/index`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceRoot: tmp }),
      });
      expect(idxRes.status).toBe(200);
      const idxBody = (await idxRes.json()) as { indexedFiles: number };
      expect(idxBody.indexedFiles).toBe(1);

      const runRes = await fetch(`${base}/agent/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          workspaceRoot: tmp,
          mode: 'ask',
          prompt: 'Explain greet()',
          modelConfigId: 'lmstudio-chat',
        }),
      });
      expect(runRes.status).toBe(200);
      const ndjson = await runRes.text();
      expect(ndjson).toContain('Verified ');
      expect(ndjson).toContain('"type":"completed"');

      // Verify patch apply + rollback round-trip
      const patchFile = path.join(tmp, 'index.ts');
      const applyRes = await fetch(`${base}/patches/apply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          workspaceRoot: tmp,
          patch: {
            id: 'patch-1',
            relativePath: 'index.ts',
            originalContent: 'export function greet() { return "BrexCode"; }\n',
            proposedContent: 'export function greet() { return "BrexCode v2"; }\n',
            unifiedDiff: '',
            state: 'generated',
          },
        }),
      });
      expect(applyRes.status).toBe(200);
      expect(fs.readFileSync(patchFile, 'utf8')).toContain('BrexCode v2');

      const rollbackRes = await fetch(`${base}/patches/rollback`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceRoot: tmp, snapshotId: 'patch-1' }),
      });
      expect(rollbackRes.status).toBe(200);
      expect(fs.readFileSync(patchFile, 'utf8')).toContain('"BrexCode"');
    } finally {
      await engine.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('enforces bearer authentication when authToken is configured', async () => {
    const engine = await createAiEngineServer({ port: 0, dbPath: ':memory:', authToken: 'secret-token-123' });
    try {
      const base = `http://127.0.0.1:${engine.port}`;
      const health = await fetch(`${base}/health`);
      expect(health.status).toBe(200);

      const unauth = await fetch(`${base}/models`);
      expect(unauth.status).toBe(401);

      const auth = await fetch(`${base}/models`, {
        headers: { authorization: 'Bearer secret-token-123' },
      });
      expect(auth.status).toBe(200);
    } finally {
      await engine.close();
    }
  });

  it('stores OS credentials without exposing secrets, tests models, and manages conversation lifecycle', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-eng-p3-'));
    fs.writeFileSync(path.join(tmp, 'app.ts'), 'export const answer = 42;\n');
    const mockFetch: typeof fetch = async (input) => {
      if (String(input).endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'gpt-4o' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    };

    const engine = await createAiEngineServer({ port: 0, dbPath: ':memory:', fetchImpl: mockFetch });
    try {
      const base = `http://127.0.0.1:${engine.port}`;
      const credRes = await fetch(`${base}/credentials`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ credentialRef: 'os:test-openai', secret: 'sk-never-return-me' }),
      });
      expect(credRes.status).toBe(200);
      const credJson = await credRes.text();
      expect(credJson).not.toContain('sk-never-return-me');

      const statusRes = await fetch(`${base}/credentials/status?refs=os:test-openai,os:missing`);
      const statusBody = (await statusRes.json()) as { status: Record<string, boolean> };
      expect(statusBody.status).toEqual({ 'os:test-openai': true, 'os:missing': false });

      const testRes = await fetch(`${base}/models/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'custom-oa',
          name: 'Custom OpenAI',
          provider: 'openai',
          modelId: 'gpt-4o',
          role: 'chat',
          baseUrl: 'https://api.openai.com/v1',
          credentialRef: 'os:test-openai',
          contextWindow: 128000,
          isLocal: false,
          enabled: true,
        }),
      });
      const testBody = (await testRes.json()) as { ok: boolean; discoveredModels: number };
      expect(testBody.ok).toBe(true);
      expect(testBody.discoveredModels).toBe(1);

      const filesRes = await fetch(`${base}/workspaces/files?workspaceRoot=${encodeURIComponent(tmp)}`);
      const filesBody = (await filesRes.json()) as { files: string[] };
      expect(filesBody.files).toContain('app.ts');

      const convCreate = await fetch(`${base}/conversations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceRoot: tmp, title: 'Chat 1', mode: 'ask' }),
      });
      const convBody = (await convCreate.json()) as { conversation: { id: string } };
      const msgsRes = await fetch(
        `${base}/conversations/messages?conversationId=${encodeURIComponent(convBody.conversation.id)}`
      );
      expect(msgsRes.status).toBe(200);

      const delRes = await fetch(
        `${base}/conversations?conversationId=${encodeURIComponent(convBody.conversation.id)}`,
        { method: 'DELETE' }
      );
      expect(delRes.status).toBe(200);
    } finally {
      await engine.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('serves inline autocomplete, git intelligence, and MCP HTTP server registration/discovery', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-eng-p6-'));
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'http://127.0.0.1:9911/mcp') {
        const rpc = JSON.parse(String(init?.body)) as { method: string; id: number };
        if (rpc.method === 'tools/list') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: rpc.id,
              result: { tools: [{ name: 'status', description: 'Check status' }] },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
      }
      if (url.includes('/api/chat')) {
        return new Response(
          JSON.stringify({ message: { content: 'return a + b;' }, done: true }) + '\n',
          { status: 200, headers: { 'content-type': 'application/x-ndjson' } }
        );
      }
      const sse = [
        JSON.stringify({ choices: [{ delta: { content: 'feat: explain git diff' }, finish_reason: 'stop' }] }),
        '[DONE]',
      ]
        .map((d) => `data: ${d}\n\n`)
        .join('');
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };

    const engine = await createAiEngineServer({ port: 0, dbPath: ':memory:', fetchImpl: mockFetch });
    try {
      const base = `http://127.0.0.1:${engine.port}`;

      const acRes = await fetch(`${base}/autocomplete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          relativePath: 'math.ts',
          language: 'typescript',
          prefix: 'function add(a: number, b: number) { ',
          suffix: ' }',
        }),
      });
      expect(acRes.status).toBe(200);
      const acBody = (await acRes.json()) as { completion: string };
      expect(acBody.completion).toContain('return a + b;');

      const gitRes = await fetch(`${base}/git/intelligence`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceRoot: tmp, action: 'commit_message' }),
      });
      expect(gitRes.status).toBe(200);

      const mcpAdd = await fetch(`${base}/mcp/servers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'remote_ops',
          name: 'Remote Ops',
          transport: 'http',
          url: 'http://127.0.0.1:9911/mcp',
          enabled: true,
          discover: true,
        }),
      });
      expect(mcpAdd.status).toBe(200);
      const mcpAddBody = (await mcpAdd.json()) as { tools: unknown[] };
      expect(mcpAddBody.tools).toHaveLength(1);

      const mcpList = await fetch(`${base}/mcp/servers`);
      const mcpListBody = (await mcpList.json()) as { servers: unknown[]; tools: unknown[] };
      expect(mcpListBody.servers).toHaveLength(1);
      expect(mcpListBody.tools).toHaveLength(1);

      const metricsRes = await fetch(`${base}/system/metrics`);
      expect(metricsRes.status).toBe(200);
      const metricsBody = (await metricsRes.json()) as { cpuCores: number; ramTotalGb: number };
      expect(metricsBody.cpuCores).toBeGreaterThan(0);
      expect(metricsBody.ramTotalGb).toBeGreaterThan(0);

      const rtSave = await fetch(`${base}/settings/local-runtime`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          provider: 'ollama',
          port: '11434',
          modelsKeptLoaded: 'single',
          serveOnLan: true,
        }),
      });
      expect(rtSave.status).toBe(200);
      const rtGet = await fetch(`${base}/settings/local-runtime`);
      const rtBody = (await rtGet.json()) as { runtime: { port: string; serveOnLan: boolean } };
      expect(rtBody.runtime.port).toBe('11434');
      expect(rtBody.runtime.serveOnLan).toBe(true);
    } finally {
      await engine.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
