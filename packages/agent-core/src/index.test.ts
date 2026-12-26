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
});
