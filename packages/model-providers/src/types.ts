import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelConfig,
  ProviderKind,
  StreamChunk,
} from '@brexcode/shared-types';

export interface ProviderCallOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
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
