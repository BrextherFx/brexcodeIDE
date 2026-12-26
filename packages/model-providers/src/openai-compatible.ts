import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatMessage,
  DiscoveredModel,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelConfig,
  ProviderKind,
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

const DEFAULT_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  lmstudio: 'http://127.0.0.1:1234/v1',
  'openai-compatible': 'http://127.0.0.1:1234/v1',
};

export class OpenAICompatibleProvider implements ModelProvider {
  constructor(public readonly kind: ProviderKind = 'openai-compatible') {}

  private resolveBaseUrl(baseUrl?: string): string {
    const raw = baseUrl || DEFAULT_BASE_URLS[this.kind] || 'http://127.0.0.1:1234/v1';
    return raw.replace(/\/+$/, '');
  }

  private buildHeaders(apiKey?: string): Record<string, string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (apiKey) {
      headers.authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  async listModels(
    config: Pick<ModelConfig, 'baseUrl' | 'provider'>,
    options?: ProviderCallOptions
  ): Promise<DiscoveredModel[]> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const baseUrl = this.resolveBaseUrl(config.baseUrl);
    const res = await fetchWithRetry(
      fetchFn,
      `${baseUrl}/models`,
      { method: 'GET', headers: this.buildHeaders(options?.apiKey) },
      { timeoutMs: options?.timeoutMs ?? 15_000, maxRetries: options?.maxRetries ?? 1, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`Failed to list models (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { data?: Array<{ id: string }> };
    return (payload.data ?? []).map((item) => ({
      id: item.id,
      name: item.id,
      provider: config.provider,
    }));
  }

  async *chatStream(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): AsyncIterable<StreamChunk> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const baseUrl = this.resolveBaseUrl(config.baseUrl);
    const body: Record<string, unknown> = {
      model: config.modelId,
      stream: true,
      messages: request.messages.map(toOpenAiMessage),
      temperature: request.temperature ?? config.temperature ?? 0.2,
    };
    if (request.maxTokens ?? config.maxOutputTokens) {
      body.max_tokens = request.maxTokens ?? config.maxOutputTokens;
    }
    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      }));
    }

    const res = await fetchWithRetry(
      fetchFn,
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: this.buildHeaders(options?.apiKey),
        body: JSON.stringify(body),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );

    if (!res.ok || !res.body) {
      throw new Error(`${this.kind} chat request failed (${res.status}): ${await res.text()}`);
    }

    const pendingToolCalls = new Map<number, { id: string; name: string; args: string }>();
    let finishReason = 'stop';

    for await (const sse of parseSseStream(res.body)) {
      if (sse.data === '[DONE]') {
        break;
      }
      const parsed = JSON.parse(sse.data) as {
        choices?: Array<{
          finish_reason?: string | null;
          delta?: {
            content?: string | null;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };

      if (parsed.usage) {
        yield {
          type: 'usage',
          usage: {
            inputTokens: parsed.usage.prompt_tokens,
            outputTokens: parsed.usage.completion_tokens,
            totalTokens: parsed.usage.total_tokens,
          },
        };
      }

      const choice = parsed.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) {
        finishReason = choice.finish_reason;
      }

      const delta = choice.delta;
      if (delta?.content) {
        yield { type: 'text_delta', delta: delta.content };
      }
      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          const existing = pendingToolCalls.get(idx) ?? {
            id: tc.id || `call_${idx}`,
            name: tc.function?.name || '',
            args: '',
          };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name = tc.function.name;
          if (tc.function?.arguments) existing.args += tc.function.arguments;
          pendingToolCalls.set(idx, existing);
        }
      }
    }

    for (const [, tc] of Array.from(pendingToolCalls.entries()).sort((a, b) => a[0] - b[0])) {
      yield {
        type: 'tool_call',
        toolCall: {
          id: tc.id,
          name: tc.name,
          arguments: safeJsonParseObject(tc.args),
        },
      };
    }

    yield { type: 'done', finishReason };
  }

  async chatComplete(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): Promise<ChatCompletionResponse> {
    return collectStreamToResponse(this.chatStream(config, request, options), config.modelId, config.provider);
  }

  async embed(
    config: ModelConfig,
    request: EmbeddingRequest,
    options?: ProviderCallOptions
  ): Promise<EmbeddingResponse> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const baseUrl = this.resolveBaseUrl(config.baseUrl);
    const res = await fetchWithRetry(
      fetchFn,
      `${baseUrl}/embeddings`,
      {
        method: 'POST',
        headers: this.buildHeaders(options?.apiKey),
        body: JSON.stringify({ model: config.modelId, input: request.texts }),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`${this.kind} embeddings failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { data?: Array<{ embedding: number[] }> };
    const vectors = (payload.data ?? []).map((item) => item.embedding);
    return {
      vectors,
      modelId: config.modelId,
      dimensions: vectors[0]?.length ?? 0,
    };
  }
}

function toOpenAiMessage(msg: ChatMessage): Record<string, unknown> {
  if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
    return {
      role: 'assistant',
      content: msg.content || null,
      tool_calls: msg.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
      })),
    };
  }
  if (msg.role === 'tool') {
    return {
      role: 'tool',
      tool_call_id: msg.toolCallId,
      content: msg.content,
    };
  }
  return { role: msg.role, content: msg.content };
}
