import { describe, expect, it } from 'vitest';
import {
  buildLastPromptFromTimeline,
  sumUsage,
  timelineFromSavedMessages,
} from './streamBuffer.js';

describe('streamBuffer helpers', () => {
  it('reconstructs user, assistant, and paired tool calls from saved history', () => {
    const items = timelineFromSavedMessages([
      { id: '1', role: 'user', content: 'Inspect package.json' },
      {
        id: '2',
        role: 'assistant',
        content: 'Let me check.',
        toolCalls: [{ id: 'tc-1', name: 'read_file', arguments: { path: 'package.json' } }],
      },
      { id: '3', role: 'tool', toolCallId: 'tc-1', name: 'read_file', content: '{"name":"brexcode"}' },
      { id: '4', role: 'assistant', content: 'Done.' },
    ]);

    expect(items).toHaveLength(4);
    expect(items[0]?.kind).toBe('user');
    expect(items[1]?.kind).toBe('assistant');
    expect(items[2]).toMatchObject({
      kind: 'tool',
      toolCall: { id: 'tc-1', name: 'read_file' },
      result: { ok: true, output: '{"name":"brexcode"}' },
    });
    expect(items[3]).toMatchObject({ kind: 'assistant', text: 'Done.' });
    expect(buildLastPromptFromTimeline(items)).toBe('Inspect package.json');
  });

  it('accumulates token usage across turns', () => {
    const first = sumUsage({}, { inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    const second = sumUsage(first, { inputTokens: 20, outputTokens: 15, totalTokens: 35 });
    expect(second).toEqual({ inputTokens: 30, outputTokens: 20, totalTokens: 50 });
  });
});
