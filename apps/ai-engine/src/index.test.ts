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
    } finally {
      await engine.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
