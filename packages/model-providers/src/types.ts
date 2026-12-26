import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelConfig,
  ProviderCapabilities,
  ProviderKind,
  StreamChunk,
} from '@brexcode/shared-types';

export interface ProviderCallOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

const PROVIDER_CAPABILITY_TABLE: Record<ProviderKind, ProviderCapabilities> = {
  lmstudio: { streaming: true, toolCalling: true, embeddings: true },
  ollama: { streaming: true, toolCalling: true, embeddings: true },
  'openai-compatible': { streaming: true, toolCalling: true, embeddings: true },
  openai: { streaming: true, toolCalling: true, embeddings: true },
  anthropic: { streaming: true, toolCalling: true, embeddings: false },
  gemini: { streaming: true, toolCalling: true, embeddings: true },
};

export function getProviderCapabilities(kind: ProviderKind): ProviderCapabilities {
  return { ...PROVIDER_CAPABILITY_TABLE[kind] };
}

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);

export async function fetchWithRetry(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  options?: Pick<ProviderCallOptions, 'timeoutMs' | 'maxRetries' | 'retryDelayMs'>
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? 2;
  const baseDelayMs = options?.retryDelayMs ?? 150;
  const timeoutMs = options?.timeoutMs ?? 60_000;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (init.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const controller = new AbortController();
    const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs) : undefined;
    const onParentAbort = () => controller.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const response = await fetchFn(url, { ...init, signal: controller.signal });
      if (!RETRYABLE_HTTP_STATUS.has(response.status) || attempt === maxRetries) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (err) {
      if (init.signal?.aborted || (err instanceof Error && err.name === 'AbortError' && !controller.signal.aborted)) {
        throw err;
      }
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
    } finally {
      if (timer) clearTimeout(timer);
      init.signal?.removeEventListener('abort', onParentAbort);
    }

    await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
  }

  throw lastError instanceof Error ? lastError : new Error('Provider request failed after retries');
}

export interface ModelProvider {
  readonly kind: ProviderKind;
  listModels(config: Pick<ModelConfig, 'baseUrl' | 'provider'>, options?: ProviderCallOptions): Promise<DiscoveredModel[]>;
  chatStream(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): AsyncIterable<StreamChunk>;
  chatComplete(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): Promise<ChatCompletionResponse>;
  embed?(
    config: ModelConfig,
    request: EmbeddingRequest,
    options?: ProviderCallOptions
  ): Promise<EmbeddingResponse>;
}

export async function collectStreamToResponse(
  stream: AsyncIterable<StreamChunk>,
  modelId: string,
  provider: ProviderKind
): Promise<ChatCompletionResponse> {
  let content = '';
  const toolCalls: ChatCompletionResponse['toolCalls'] = [];
  let usage: ChatCompletionResponse['usage'];
  let finishReason = 'stop';

  for await (const chunk of stream) {
    if (chunk.type === 'text_delta') {
      content += chunk.delta;
    } else if (chunk.type === 'tool_call') {
      toolCalls.push(chunk.toolCall);
    } else if (chunk.type === 'usage') {
      usage = chunk.usage;
    } else if (chunk.type === 'done') {
      finishReason = chunk.finishReason;
    }
  }

  return {
    content,
    toolCalls,
    usage,
    finishReason,
    modelId,
    provider,
  };
}

export async function* parseSseStream(body: ReadableStream<Uint8Array>): AsyncIterable<{ event?: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex: number;
      while ((sepIndex = buffer.indexOf('\n\n')) !== -1 || (sepIndex = buffer.indexOf('\r\n\r\n')) !== -1) {
        const delimiterLength = buffer.startsWith('\r\n\r\n', sepIndex) ? 4 : 2;
        const rawBlock = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + delimiterLength);

        let event: string | undefined;
        const dataLines: string[] = [];
        for (const line of rawBlock.split(/\r?\n/)) {
          if (line.startsWith('event:')) {
            event = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length > 0) {
          yield { event, data: dataLines.join('\n') };
        }
      }
    }

    const tail = buffer.trim();
    if (tail) {
      for (const line of tail.split(/\r?\n/)) {
        if (line.startsWith('data:')) {
          yield { data: line.slice(5).trimStart() };
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function* parseNdjsonStream(body: ReadableStream<Uint8Array>): AsyncIterable<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          yield JSON.parse(trimmed);
        }
      }
    }
    const finalLine = buffer.trim();
    if (finalLine) {
      yield JSON.parse(finalLine);
    }
  } finally {
    reader.releaseLock();
  }
}

export function safeJsonParseObject(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}
