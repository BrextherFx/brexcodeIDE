import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatMessage,
  DiscoveredModel,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelConfig,
  StreamChunk,
} from '@brexcode/shared-types';
import {
  collectStreamToResponse,
  fetchWithRetry,
  type ModelProvider,
  parseNdjsonStream,
  type ProviderCallOptions,
} from './types.js';

export class OllamaProvider implements ModelProvider {
  public readonly kind = 'ollama' as const;

  private resolveBaseUrl(baseUrl?: string): string {
    return (baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  }

  async listModels(
    config: Pick<ModelConfig, 'baseUrl' | 'provider'>,
    options?: ProviderCallOptions
  ): Promise<DiscoveredModel[]> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/api/tags`,
      { method: 'GET' },
      { timeoutMs: options?.timeoutMs ?? 15_000, maxRetries: options?.maxRetries ?? 1, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`Ollama /api/tags failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { models?: Array<{ name: string }> };
    return (payload.models ?? []).map((m) => ({
      id: m.name,
      name: m.name,
      provider: 'ollama',
    }));
  }

  async *chatStream(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): AsyncIterable<StreamChunk> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const body: Record<string, unknown> = {
      model: config.modelId,
      stream: true,
      messages: request.messages.map(toOllamaMessage),
      options: {
        temperature: request.temperature ?? config.temperature ?? 0.2,
        num_ctx: config.contextWindow,
        ...(request.maxTokens ?? config.maxOutputTokens
          ? { num_predict: request.maxTokens ?? config.maxOutputTokens }
          : {}),
      },
    };
    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/api/chat`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok || !res.body) {
      throw new Error(`Ollama chat failed (${res.status}): ${await res.text()}`);
    }

    let callCounter = 0;
    let finishReason = 'stop';

    for await (const rawItem of parseNdjsonStream(res.body)) {
      const item = rawItem as {
        done?: boolean;
        done_reason?: string;
        prompt_eval_count?: number;
        eval_count?: number;
        message?: {
          content?: string;
          tool_calls?: Array<{ function?: { name?: string; arguments?: Record<string, unknown> } }>;
        };
      };

      if (item.message?.content) {
        yield { type: 'text_delta', delta: item.message.content };
      }
      if (item.message?.tool_calls) {
        for (const tc of item.message.tool_calls) {
          if (tc.function?.name) {
            callCounter += 1;
            yield {
              type: 'tool_call',
              toolCall: {
                id: `ollama_call_${callCounter}`,
                name: tc.function.name,
                arguments: tc.function.arguments ?? {},
              },
            };
          }
        }
      }
      if (item.done) {
        finishReason = item.done_reason || 'stop';
        if (item.prompt_eval_count !== undefined || item.eval_count !== undefined) {
          yield {
            type: 'usage',
            usage: {
              inputTokens: item.prompt_eval_count,
              outputTokens: item.eval_count,
              totalTokens: (item.prompt_eval_count ?? 0) + (item.eval_count ?? 0),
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
    return collectStreamToResponse(this.chatStream(config, request, options), config.modelId, 'ollama');
  }

  async embed(
    config: ModelConfig,
    request: EmbeddingRequest,
    options?: ProviderCallOptions
  ): Promise<EmbeddingResponse> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/api/embed`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: config.modelId, input: request.texts }),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`Ollama embed failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as { embeddings?: number[][] };
    const vectors = payload.embeddings ?? [];
    return {
      vectors,
      modelId: config.modelId,
      dimensions: vectors[0]?.length ?? 0,
    };
  }
}

function toOllamaMessage(msg: ChatMessage): Record<string, unknown> {
  return {
    role: msg.role,
    content: msg.content,
    ...(msg.toolCalls ? { tool_calls: msg.toolCalls.map((tc) => ({ function: { name: tc.name, arguments: tc.arguments } })) } : {}),
  };
}
