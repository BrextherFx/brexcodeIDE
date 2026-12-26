import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  ModelConfig,
  StreamChunk,
} from '@brexcode/shared-types';
import {
  collectStreamToResponse,
  fetchWithRetry,
  type ModelProvider,
  parseSseStream,
  type ProviderCallOptions,
  safeJsonParseObject,
} from './types.js';

export class AnthropicProvider implements ModelProvider {
  public readonly kind = 'anthropic' as const;

  private resolveBaseUrl(baseUrl?: string): string {
    return (baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  }

  async listModels(
    config: Pick<ModelConfig, 'baseUrl' | 'provider'>,
    options?: ProviderCallOptions
  ): Promise<DiscoveredModel[]> {
    if (!options?.apiKey) {
      return [
        { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', provider: 'anthropic' },
        { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet', provider: 'anthropic' },
      ];
    }
    const fetchFn = options.fetchImpl ?? fetch;
    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/models`,
      {
        method: 'GET',
        headers: {
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
      },
      { timeoutMs: options?.timeoutMs ?? 15_000, maxRetries: options?.maxRetries ?? 1, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`Anthropic models request failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { data?: Array<{ id: string; display_name?: string }> };
    return (payload.data ?? []).map((m) => ({
      id: m.id,
      name: m.display_name || m.id,
      provider: 'anthropic',
    }));
  }

  async *chatStream(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): AsyncIterable<StreamChunk> {
    if (!options?.apiKey) {
      throw new Error('Anthropic API key missing for credentialRef.');
    }
    const fetchFn = options.fetchImpl ?? fetch;
    const systemParts: string[] = [];
    const messages: Array<Record<string, unknown>> = [];

    for (const msg of request.messages) {
      if (msg.role === 'system') {
        systemParts.push(msg.content);
      } else if (msg.role === 'tool') {
        messages.push({
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: msg.toolCallId, content: msg.content }],
        });
      } else if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
        const blocks: Array<Record<string, unknown>> = [];
        if (msg.content) blocks.push({ type: 'text', text: msg.content });
        for (const tc of msg.toolCalls) {
          blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.arguments });
        }
        messages.push({ role: 'assistant', content: blocks });
      } else {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    const body: Record<string, unknown> = {
      model: config.modelId,
      max_tokens: request.maxTokens ?? config.maxOutputTokens ?? 4096,
      stream: true,
      messages,
      ...(systemParts.length > 0 ? { system: systemParts.join('\n\n') } : {}),
      ...(request.temperature ?? config.temperature !== undefined
        ? { temperature: request.temperature ?? config.temperature }
        : {}),
      ...(request.tools && request.tools.length > 0
        ? {
            tools: request.tools.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.parameters,
            })),
          }
        : {}),
    };

    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/messages`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );

    if (!res.ok || !res.body) {
      throw new Error(`Anthropic chat failed (${res.status}): ${await res.text()}`);
    }

    const activeToolBlocks = new Map<number, { id: string; name: string; rawJson: string }>();
    let finishReason = 'end_turn';

    for await (const sse of parseSseStream(res.body)) {
      if (sse.data === '[DONE]') break;
      const evt = JSON.parse(sse.data) as {
        type?: string;
        index?: number;
        content_block?: { type?: string; id?: string; name?: string };
        delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string };
        usage?: { input_tokens?: number; output_tokens?: number };
      };

      if (evt.type === 'content_block_start' && evt.content_block?.type === 'tool_use') {
        activeToolBlocks.set(evt.index ?? 0, {
          id: evt.content_block.id || `ant_${evt.index ?? 0}`,
          name: evt.content_block.name || '',
          rawJson: '',
        });
      } else if (evt.type === 'content_block_delta') {
        if (evt.delta?.type === 'text_delta' && evt.delta.text) {
          yield { type: 'text_delta', delta: evt.delta.text };
        } else if (evt.delta?.type === 'input_json_delta' && evt.delta.partial_json) {
          const block = activeToolBlocks.get(evt.index ?? 0);
          if (block) block.rawJson += evt.delta.partial_json;
        }
      } else if (evt.type === 'content_block_stop') {
        const idx = evt.index ?? 0;
        const block = activeToolBlocks.get(idx);
        if (block) {
          activeToolBlocks.delete(idx);
          yield {
            type: 'tool_call',
            toolCall: {
              id: block.id,
              name: block.name,
              arguments: safeJsonParseObject(block.rawJson),
            },
          };
        }
      } else if (evt.type === 'message_delta') {
        if (evt.delta?.stop_reason) finishReason = evt.delta.stop_reason;
        if (evt.usage) {
          yield {
            type: 'usage',
            usage: {
              inputTokens: evt.usage.input_tokens,
              outputTokens: evt.usage.output_tokens,
            },
          };
        }
      }
    }

    yield { type: 'done', finishReason };
  }

  async chatComplete(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): Promise<ChatCompletionResponse> {
    return collectStreamToResponse(this.chatStream(config, request, options), config.modelId, 'anthropic');
  }
}
