import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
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
  parseSseStream,
  type ProviderCallOptions,
} from './types.js';

export class GeminiProvider implements ModelProvider {
  public readonly kind = 'gemini' as const;

  private resolveBaseUrl(baseUrl?: string): string {
    return (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  }

  async listModels(
    config: Pick<ModelConfig, 'baseUrl' | 'provider'>,
    options?: ProviderCallOptions
  ): Promise<DiscoveredModel[]> {
    if (!options?.apiKey) {
      return [
        { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini' },
        { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', provider: 'gemini' },
      ];
    }
    const fetchFn = options.fetchImpl ?? fetch;
    const res = await fetchWithRetry(
      fetchFn,
      `${this.resolveBaseUrl(config.baseUrl)}/models?key=${encodeURIComponent(options.apiKey)}`,
      { method: 'GET' },
      { timeoutMs: options?.timeoutMs ?? 15_000, maxRetries: options?.maxRetries ?? 1, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok) {
      throw new Error(`Gemini listModels failed (${res.status}): ${await res.text()}`);
    }
    const payload = (await res.json()) as {
      models?: Array<{ name: string; displayName?: string; inputTokenLimit?: number }>;
    };
    return (payload.models ?? []).map((m) => ({
      id: m.name.replace(/^models\//, ''),
      name: m.displayName || m.name,
      provider: 'gemini',
      contextWindow: m.inputTokenLimit,
    }));
  }

  async *chatStream(
    config: ModelConfig,
    request: ChatCompletionRequest,
    options?: ProviderCallOptions
  ): AsyncIterable<StreamChunk> {
    if (!options?.apiKey) {
      throw new Error('Google Gemini API key missing for credentialRef.');
    }
    const fetchFn = options.fetchImpl ?? fetch;
    const systemTexts: string[] = [];
    const contents: Array<Record<string, unknown>> = [];

    for (const msg of request.messages) {
      if (msg.role === 'system') {
        systemTexts.push(msg.content);
      } else if (msg.role === 'tool') {
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: msg.name || 'tool',
                response: { content: msg.content },
              },
            },
          ],
        });
      } else if (msg.role === 'assistant') {
        const parts: Array<Record<string, unknown>> = [];
        if (msg.content) parts.push({ text: msg.content });
        for (const tc of msg.toolCalls ?? []) {
          parts.push({ functionCall: { name: tc.name, args: tc.arguments } });
        }
        contents.push({ role: 'model', parts });
      } else {
        contents.push({ role: 'user', parts: [{ text: msg.content }] });
      }
    }

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: request.temperature ?? config.temperature ?? 0.2,
        ...(request.maxTokens ?? config.maxOutputTokens
          ? { maxOutputTokens: request.maxTokens ?? config.maxOutputTokens }
          : {}),
      },
      ...(systemTexts.length > 0
        ? { systemInstruction: { parts: [{ text: systemTexts.join('\n\n') }] } }
        : {}),
      ...(request.tools && request.tools.length > 0
        ? {
            tools: [
              {
                functionDeclarations: request.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: t.parameters,
                })),
              },
            ],
          }
        : {}),
    };

    const url = `${this.resolveBaseUrl(config.baseUrl)}/models/${encodeURIComponent(config.modelId)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(options.apiKey)}`;
    const res = await fetchWithRetry(
      fetchFn,
      url,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: request.signal,
      },
      { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
    );
    if (!res.ok || !res.body) {
      throw new Error(`Gemini chat failed (${res.status}): ${await res.text()}`);
    }

    let callSeq = 0;
    let finishReason = 'STOP';

    for await (const sse of parseSseStream(res.body)) {
      if (sse.data === '[DONE]') break;
      const evt = JSON.parse(sse.data) as {
        candidates?: Array<{
          finishReason?: string;
          content?: {
            parts?: Array<{
              text?: string;
              functionCall?: { name?: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };

      if (evt.usageMetadata) {
        yield {
          type: 'usage',
          usage: {
            inputTokens: evt.usageMetadata.promptTokenCount,
            outputTokens: evt.usageMetadata.candidatesTokenCount,
            totalTokens: evt.usageMetadata.totalTokenCount,
          },
        };
      }

      const cand = evt.candidates?.[0];
      if (!cand) continue;
      if (cand.finishReason) finishReason = cand.finishReason;
      for (const part of cand.content?.parts ?? []) {
        if (part.text) {
          yield { type: 'text_delta', delta: part.text };
        }
        if (part.functionCall?.name) {
          callSeq += 1;
          yield {
            type: 'tool_call',
            toolCall: {
              id: `gemini_call_${callSeq}`,
              name: part.functionCall.name,
              arguments: part.functionCall.args ?? {},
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
    return collectStreamToResponse(this.chatStream(config, request, options), config.modelId, 'gemini');
  }

  async embed(
    config: ModelConfig,
    request: EmbeddingRequest,
    options?: ProviderCallOptions
  ): Promise<EmbeddingResponse> {
    if (!options?.apiKey) {
      throw new Error('Google Gemini API key missing for embeddings.');
    }
    const fetchFn = options.fetchImpl ?? fetch;
    const vectors: number[][] = [];
    for (const text of request.texts) {
      const url = `${this.resolveBaseUrl(config.baseUrl)}/models/${encodeURIComponent(config.modelId)}:embedContent?key=${encodeURIComponent(options.apiKey)}`;
      const res = await fetchWithRetry(
        fetchFn,
        url,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ content: { parts: [{ text }] } }),
          signal: request.signal,
        },
        { timeoutMs: config.timeoutMs ?? options?.timeoutMs, maxRetries: options?.maxRetries, retryDelayMs: options?.retryDelayMs }
      );
      if (!res.ok) {
        throw new Error(`Gemini embed failed (${res.status}): ${await res.text()}`);
      }
      const payload = (await res.json()) as { embedding?: { values?: number[] } };
      vectors.push(payload.embedding?.values ?? []);
    }
    return {
      vectors,
      modelId: config.modelId,
      dimensions: vectors[0]?.length ?? 0,
    };
  }
}
