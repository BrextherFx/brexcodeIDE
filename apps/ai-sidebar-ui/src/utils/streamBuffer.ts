import type { ChatMessage, TokenUsage } from '@brexcode/shared-types';
import type { TimelineItem } from '@brexcode/ui-components';

/**
 * Normalizes persisted SQLite conversation messages into structured Cline timeline entries,
 * collapsing consecutive empty or internal system messages while surfacing historical tool calls.
 */
export function timelineFromSavedMessages(messages: ChatMessage[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  const toolIndexByCallId = new Map<string, number>();

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i]!;
    const baseId = msg.id ?? `hist-${i}`;

    if (msg.role === 'user') {
      items.push({
        kind: 'user',
        id: baseId,
        text: msg.content,
        ...(msg.createdAt ? { createdAt: msg.createdAt } : {}),
      });
      continue;
    }

    if (msg.role === 'assistant') {
      if (msg.content.trim()) {
        items.push({
          kind: 'assistant',
          id: baseId,
          text: msg.content,
        });
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const call of msg.toolCalls) {
          const nextIdx = items.length;
          items.push({
            kind: 'tool',
            id: `tool-${call.id}`,
            toolCall: call,
            startedAt: 0,
          });
          toolIndexByCallId.set(call.id, nextIdx);
        }
      }
      continue;
    }

    if (msg.role === 'tool' && msg.toolCallId) {
      const idx = toolIndexByCallId.get(msg.toolCallId);
      if (idx !== undefined) {
        const existing = items[idx];
        if (existing?.kind === 'tool') {
          items[idx] = {
            ...existing,
            result: {
              toolCallId: msg.toolCallId,
              name: msg.name ?? existing.toolCall.name,
              ok: !msg.content.startsWith('Tool "') && !msg.content.startsWith('Approval required'),
              output: msg.content,
            },
          };
        }
      }
    }
  }

  return items;
}

export function sumUsage(current: TokenUsage, incoming: TokenUsage): TokenUsage {
  const inputTokens = (current.inputTokens ?? 0) + (incoming.inputTokens ?? 0);
  const outputTokens = (current.outputTokens ?? 0) + (incoming.outputTokens ?? 0);
  const totalTokens =
    (current.totalTokens ?? (current.inputTokens ?? 0) + (current.outputTokens ?? 0)) +
    (incoming.totalTokens ?? (incoming.inputTokens ?? 0) + (incoming.outputTokens ?? 0));
  return { inputTokens, outputTokens, totalTokens };
}

export function buildLastPromptFromTimeline(items: TimelineItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item?.kind === 'user') return item.text;
  }
  return undefined;
}
