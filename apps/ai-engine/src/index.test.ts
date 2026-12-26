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
});
