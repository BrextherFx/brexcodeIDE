import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentOrchestrator } from '@brexcode/agent-core';
import { HybridRetriever } from '@brexcode/code-retrieval';
import { CodebaseIndexer } from '@brexcode/codebase-indexer';
import { CompositeSecretResolver } from '@brexcode/config';
import { BrexCodeDatabase } from '@brexcode/database';
import { createDefaultLocalModelPresets, ModelManager } from '@brexcode/model-providers';
import type { AgentEvent } from '@brexcode/shared-types';
import { ToolRegistry } from '@brexcode/tool-registry';
import { describe, expect, it } from 'vitest';

export interface AgentEvalTask {
  id: string;
  category: 'search' | 'bugfix' | 'api' | 'ui' | 'test' | 'refactor';
  prompt: string;
  requiredVerification: string;
}

export const BENCHMARK_TASKS: AgentEvalTask[] = [
  { id: 'eval-find-fn', category: 'search', prompt: 'Locate the authentication verification handler.', requiredVerification: 'symbol_citation' },
  { id: 'eval-fix-ts', category: 'bugfix', prompt: 'Fix the off-by-one bug in pagination.ts.', requiredVerification: 'vitest' },
  { id: 'eval-add-endpoint', category: 'api', prompt: 'Add GET /healthz returning uptime.', requiredVerification: 'integration_test' },
  { id: 'eval-react-comp', category: 'ui', prompt: 'Create a reusable StatusBadge React component.', requiredVerification: 'tsc' },
  { id: 'eval-fix-test', category: 'test', prompt: 'Diagnose and repair the failing unit test.', requiredVerification: 'vitest' },
  { id: 'eval-refactor', category: 'refactor', prompt: 'Extract token validation across auth and middleware.', requiredVerification: 'tsc && vitest' },
];

function scriptedSseFetch(turns: Array<{ text?: string; toolCall?: { name: string; args: Record<string, unknown> } }>): typeof fetch {
  let step = 0;
  return async (input) => {
    if (String(input).includes('/api/embed')) {
      return new Response(JSON.stringify({ embeddings: [[1, 0, 0]] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const current = turns[Math.min(step, turns.length - 1)]!;
    step += 1;
    const events: string[] = [];
    if (current.toolCall) {
      events.push(
        JSON.stringify({
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: `eval_tc_${step}`,
                    function: { name: current.toolCall.name, arguments: JSON.stringify(current.toolCall.args) },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
          usage: { prompt_tokens: 45, completion_tokens: 18, total_tokens: 63 },
        })
      );
    } else {
      events.push(
        JSON.stringify({
          choices: [{ delta: { content: current.text || 'Done.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42 },
        })
      );
    }
    events.push('[DONE]');
    const payload = events.map((d) => `data: ${d}\n\n`).join('');
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(payload));
          c.close();
        },
      }),
      { status: 200 }
    );
  };
}

describe('BrexCode Agent Benchmark Suite', () => {
  it('defines all six benchmark categories and executes core multi-file agent eval tasks', async () => {
    expect(BENCHMARK_TASKS.length).toBeGreaterThanOrEqual(6);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-evals-'));
    const db = new BrexCodeDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, 'src', 'auth.ts'),
        'export function verifySessionSignature(sig: string) {\n  return sig.startsWith("bx_");\n}\n'
      );
      fs.writeFileSync(
        path.join(tmp, 'src', 'pagination.ts'),
        'export function slicePage(items: number[], page: number, size: number) {\n  const start = page * size;\n  return items.slice(start, start + size - 1);\n}\n'
      );
      fs.writeFileSync(path.join(tmp, 'src', 'untouched.ts'), 'export const keepMe = "unchanged";\n');

      const indexer = new CodebaseIndexer(db);
      const idx = await indexer.indexWorkspaceAsync(tmp);
      expect(idx.indexedFiles).toBe(3);

      const retriever = new HybridRetriever(db);

      // Eval 1: Repository search outside active editor
      let capturedContext = '';
      const eval1Fetch: typeof fetch = async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
        capturedContext = body.messages[0]?.content ?? '';
        return scriptedSseFetch([{ text: 'Found verifySessionSignature in src/auth.ts' }])(_url, init);
      };
      const m1 = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: eval1Fetch });
      for (const p of createDefaultLocalModelPresets()) m1.registerModel(p);
      const o1 = new AgentOrchestrator(db, m1, new ToolRegistry(), retriever);
      const c1 = db.createConversation(idx.workspaceId, 'Eval search', 'ask');
      const e1: AgentEvent[] = [];
      for await (const ev of o1.run({
        workspaceId: idx.workspaceId,
        workspaceRoot: tmp,
        conversationId: c1.id,
        mode: 'ask',
        prompt: 'Where is verifySessionSignature implemented?',
        modelConfigId: 'lmstudio-chat',
      })) {
        e1.push(ev);
      }
      expect(capturedContext).toContain('verifySessionSignature');
      expect(e1.some((e) => e.type === 'completed')).toBe(true);

      // Eval 2: Bugfix + diagnostics verification + zero unnecessary file changes
      const eval2Fetch = scriptedSseFetch([
        {
          toolCall: {
            name: 'apply_patch',
            args: { path: 'src/pagination.ts', search: 'start + size - 1', replace: 'start + size' },
          },
        },
        { toolCall: { name: 'get_diagnostics', args: { path: 'src/pagination.ts' } } },
        { text: 'Fixed off-by-one slice end and verified diagnostics.' },
      ]);
      const m2 = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: eval2Fetch });
      for (const p of createDefaultLocalModelPresets()) m2.registerModel(p);
      const o2 = new AgentOrchestrator(db, m2, new ToolRegistry(), retriever);
      const c2 = db.createConversation(idx.workspaceId, 'Eval bugfix', 'agent');
      const e2: AgentEvent[] = [];
      for await (const ev of o2.run({
        workspaceId: idx.workspaceId,
        workspaceRoot: tmp,
        conversationId: c2.id,
        mode: 'agent',
        prompt: BENCHMARK_TASKS[1]!.prompt,
        modelConfigId: 'lmstudio-chat',
        applyWritesImmediately: true,
        diagnosticsHandler: async () => '0 errors',
      })) {
        e2.push(ev);
      }

      const done2 = e2.find((e) => e.type === 'completed');
      expect(done2?.type).toBe('completed');
      if (done2?.type === 'completed') {
        expect(done2.patches).toHaveLength(1);
        expect(done2.patches[0]?.relativePath).toBe('src/pagination.ts');
        expect(done2.patches[0]?.state).toBe('verified');
      }
      expect(fs.readFileSync(path.join(tmp, 'src', 'pagination.ts'), 'utf8')).toContain('start + size)');
      expect(fs.readFileSync(path.join(tmp, 'src', 'untouched.ts'), 'utf8')).toContain('unchanged');
      expect(db.getWorkspaceTokenUsage(idx.workspaceId).outputTokens).toBeGreaterThan(0);

      // Eval 3: Add new file/endpoint & verify untouched existing files + zero tool failures
      const eval3Fetch = scriptedSseFetch([
        {
          toolCall: {
            name: 'write_file',
            args: { path: 'src/healthz.ts', content: 'export function getHealthz() { return { ok: true }; }\n' },
          },
        },
        { toolCall: { name: 'get_diagnostics', args: { path: 'src/healthz.ts' } } },
        { text: 'Added healthz module and checked diagnostics.' },
      ]);
      const m3 = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: eval3Fetch });
      for (const p of createDefaultLocalModelPresets()) m3.registerModel(p);
      const o3 = new AgentOrchestrator(db, m3, new ToolRegistry(), retriever);
      const c3 = db.createConversation(idx.workspaceId, 'Eval healthz', 'agent');
      const e3: AgentEvent[] = [];
      for await (const ev of o3.run({
        workspaceId: idx.workspaceId,
        workspaceRoot: tmp,
        conversationId: c3.id,
        mode: 'agent',
        prompt: BENCHMARK_TASKS[2]!.prompt,
        modelConfigId: 'lmstudio-chat',
        applyWritesImmediately: true,
        diagnosticsHandler: async () => '0 errors',
      })) {
        e3.push(ev);
      }
      expect(fs.readFileSync(path.join(tmp, 'src', 'healthz.ts'), 'utf8')).toContain('getHealthz');
      expect(e3.filter((e) => e.type === 'tool_result' && !e.result.ok)).toHaveLength(0);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
