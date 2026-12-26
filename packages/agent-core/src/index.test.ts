import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CompositeSecretResolver } from '@brexcode/config';
import { BrexCodeDatabase } from '@brexcode/database';
import { createDefaultLocalModelPresets, ModelManager } from '@brexcode/model-providers';
import type { AgentEvent } from '@brexcode/shared-types';
import { ToolRegistry } from '@brexcode/tool-registry';
import { describe, expect, it } from 'vitest';
import { AgentOrchestrator } from './index.js';

describe('AgentOrchestrator', () => {
  it('runs a multi-step tool loop, proposes a patch, and completes', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-agent-'));
    const db = new BrexCodeDatabase(':memory:');
    try {
      fs.writeFileSync(path.join(tmp, 'math.ts'), 'export const add = (a: number, b: number) => a - b;\n');
      const ws = db.upsertWorkspace(tmp);
      const conv = db.createConversation(ws.id, 'Fix add', 'agent');

      let callNum = 0;
      const mockFetch: typeof fetch = async () => {
        callNum += 1;
        const events =
          callNum === 1
            ? [
                JSON.stringify({
                  choices: [
                    {
                      delta: {
                        tool_calls: [
                          {
                            index: 0,
                            id: 'call_patch',
                            function: {
                              name: 'apply_patch',
                              arguments: JSON.stringify({ path: 'math.ts', search: 'a - b', replace: 'a + b' }),
                            },
                          },
                        ],
                      },
                      finish_reason: 'tool_calls',
                    },
                  ],
                }),
                '[DONE]',
              ]
            : [
                JSON.stringify({ choices: [{ delta: { content: 'Proposed fix to add(a, b) for review.' }, finish_reason: 'stop' }] }),
                '[DONE]',
              ];

        const payload = events.map((e) => `data: ${e}\n\n`).join('');
        return new Response(new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode(payload));
            c.close();
          },
        }), { status: 200 });
      };

      const models = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: mockFetch });
      for (const preset of createDefaultLocalModelPresets()) models.registerModel(preset);

      const orchestrator = new AgentOrchestrator(db, models, new ToolRegistry());
      const events: AgentEvent[] = [];
      for await (const ev of orchestrator.run({
        workspaceId: ws.id,
        workspaceRoot: tmp,
        conversationId: conv.id,
        mode: 'agent',
        prompt: 'Fix the bug in math.ts',
        modelConfigId: 'lmstudio-chat',
      })) {
        events.push(ev);
      }

      expect(events.some((e) => e.type === 'patch_proposed')).toBe(true);
      const done = events.find((e) => e.type === 'completed');
      expect(done?.type).toBe('completed');
      if (done?.type === 'completed') {
        expect(done.patches).toHaveLength(1);
        expect(done.patches[0]!.state).toBe('generated');
      }
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('creates rollback snapshots, verifies patches via get_diagnostics, and stops infinite loops', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-agent-p5-'));
    const db = new BrexCodeDatabase(':memory:');
    try {
      fs.writeFileSync(path.join(tmp, '.brexcoderules'), 'Always verify edits with get_diagnostics.\n');
      fs.writeFileSync(path.join(tmp, 'val.ts'), 'export const v = 1;\n');
      const ws = db.upsertWorkspace(tmp);
      const conv = db.createConversation(ws.id, 'Apply and Verify', 'agent');

      let step = 0;
      const verifyFetch: typeof fetch = async () => {
        step += 1;
        const events =
          step === 1
            ? [
                JSON.stringify({
                  choices: [
                    {
                      delta: {
                        tool_calls: [
                          {
                            index: 0,
                            id: 'call_w',
                            function: {
                              name: 'write_file',
                              arguments: JSON.stringify({ path: 'val.ts', content: 'export const v = 2;\n' }),
                            },
                          },
                        ],
                      },
                      finish_reason: 'tool_calls',
                    },
                  ],
                }),
                '[DONE]',
              ]
            : step === 2
              ? [
                  JSON.stringify({
                    choices: [
                      {
                        delta: {
                          tool_calls: [
                            {
                              index: 0,
                              id: 'call_d',
                              function: { name: 'get_diagnostics', arguments: '{}' },
                            },
                          ],
                        },
                        finish_reason: 'tool_calls',
                      },
                    ],
                  }),
                  '[DONE]',
                ]
              : [
                  JSON.stringify({
                    choices: [{ delta: { content: 'Updated and verified.' }, finish_reason: 'stop' }],
                  }),
                  '[DONE]',
                ];

        const payload = events.map((e) => `data: ${e}\n\n`).join('');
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

      const models = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: verifyFetch });
      for (const preset of createDefaultLocalModelPresets()) models.registerModel(preset);

      const orchestrator = new AgentOrchestrator(db, models, new ToolRegistry());
      const events: AgentEvent[] = [];
      for await (const ev of orchestrator.run({
        workspaceId: ws.id,
        workspaceRoot: tmp,
        conversationId: conv.id,
        mode: 'agent',
        prompt: 'Update val.ts to 2 and verify',
        modelConfigId: 'lmstudio-chat',
        applyWritesImmediately: true,
        diagnosticsHandler: async () => '0 errors',
      })) {
        events.push(ev);
      }

      const done = events.find((e) => e.type === 'completed');
      expect(done?.type).toBe('completed');
      if (done?.type === 'completed') {
        expect(done.patches[0]?.state).toBe('verified');
        const snap = db.getPatchSnapshot(done.patches[0]!.id);
        expect(snap?.originalContent).toBe('export const v = 1;\n');
      }

      // Now verify repeated-tool loop detection
      const loopConv = db.createConversation(ws.id, 'Loop test', 'agent');
      const loopFetch: typeof fetch = async () => {
        const payload = [
          JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, id: `loop_${Date.now()}`, function: { name: 'read_file', arguments: '{"path":"val.ts"}' } },
                  ],
                },
                finish_reason: 'tool_calls',
              },
            ],
          }),
          '[DONE]',
        ]
          .map((e) => `data: ${e}\n\n`)
          .join('');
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

      const loopModels = new ModelManager({ secretResolver: new CompositeSecretResolver({}), fetchImpl: loopFetch });
      for (const preset of createDefaultLocalModelPresets()) loopModels.registerModel(preset);
      const loopOrch = new AgentOrchestrator(db, loopModels, new ToolRegistry());
      const loopEvents: AgentEvent[] = [];
      for await (const ev of loopOrch.run({
        workspaceId: ws.id,
        workspaceRoot: tmp,
        conversationId: loopConv.id,
        mode: 'agent',
        prompt: 'Loop test',
        modelConfigId: 'lmstudio-chat',
      })) {
        loopEvents.push(ev);
      }
      expect(loopEvents.some((e) => e.type === 'error' && e.message.includes('Loop detected'))).toBe(true);

      // Verify bounded parallel subagents
      const parOrch = new AgentOrchestrator(db, models, new ToolRegistry());
      const parRes = await parOrch.runParallel(
        [
          {
            taskId: 'sub-a',
            roleHint: 'Reviewer',
            workspaceId: ws.id,
            workspaceRoot: tmp,
            conversationId: conv.id,
            mode: 'ask',
            prompt: 'Inspect A',
            modelConfigId: 'lmstudio-chat',
          },
          {
            taskId: 'sub-b',
            roleHint: 'Tester',
            workspaceId: ws.id,
            workspaceRoot: tmp,
            conversationId: conv.id,
            mode: 'ask',
            prompt: 'Inspect B',
            modelConfigId: 'lmstudio-chat',
          },
        ],
        2
      );
      expect(parRes).toHaveLength(2);
      expect(parRes.every((r) => r.status === 'completed')).toBe(true);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
