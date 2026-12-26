import { CompositeSecretResolver } from '@brexcode/config';
import { describe, expect, it } from 'vitest';
import { createDefaultLocalModelPresets, ModelManager } from './index.js';

function sseResponse(events: string[]): Response {
  const payload = events.map((data) => `data: ${data}\n\n`).join('');
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function ndjsonResponse(items: unknown[]): Response {
  const payload = items.map((i) => JSON.stringify(i)).join('\n') + '\n';
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  }), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
}

describe('ModelManager & local/cloud providers', () => {
  it('streams text and tool calls from LM Studio / OpenAI-compatible SSE', async () => {
    const mockFetch: typeof fetch = async () =>
      sseResponse([
        JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] }),
        JSON.stringify({ choices: [{ delta: { content: 'BrexCode', tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"path":' } }] } }] }),
        JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"src/app.ts"}' } }] }, finish_reason: 'tool_calls' }] }),
        '[DONE]',
      ]);

    const manager = new ModelManager({
      secretResolver: new CompositeSecretResolver({}),
      fetchImpl: mockFetch,
    });
    for (const preset of createDefaultLocalModelPresets()) manager.registerModel(preset);

    const res = await manager.chatComplete({
      modelConfigId: 'lmstudio-chat',
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(res.content).toBe('Hello BrexCode');
    expect(res.toolCalls).toEqual([{ id: 'call_1', name: 'read_file', arguments: { path: 'src/app.ts' } }]);
    expect(res.finishReason).toBe('tool_calls');
  });

  it('streams NDJSON from Ollama and enforces local-only mode against cloud providers', async () => {
    const mockFetch: typeof fetch = async () =>
      ndjsonResponse([
        { message: { content: 'Local ' }, done: false },
        { message: { content: 'Ollama' }, done: true, done_reason: 'stop', prompt_eval_count: 10, eval_count: 5 },
      ]);

    const resolver = new CompositeSecretResolver({ OPENAI_API_KEY: 'sk-123' });
    const manager = new ModelManager({ secretResolver: resolver, localOnlyMode: true, fetchImpl: mockFetch });
    for (const preset of createDefaultLocalModelPresets()) {
      manager.registerModel({ ...preset, enabled: true });
    }

    const localRes = await manager.chatComplete({
      modelConfigId: 'ollama-chat',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(localRes.content).toBe('Local Ollama');
    expect(localRes.usage?.totalTokens).toBe(15);

    await expect(
      manager.chatComplete({ modelConfigId: 'openai-agent', messages: [{ role: 'user', content: 'hi' }] })
    ).rejects.toThrow(/local-only mode/i);
  });

  it('parses Anthropic and Gemini SSE streams with tool calls', async () => {
    const resolver = new CompositeSecretResolver({
      ANTHROPIC_API_KEY: 'ant-key',
      GEMINI_API_KEY: 'gem-key',
    });

    const antFetch: typeof fetch = async () =>
      sseResponse([
        JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Claude ' } }),
        JSON.stringify({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu_1', name: 'list_files' } }),
        JSON.stringify({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"dir":"src"}' } }),
        JSON.stringify({ type: 'content_block_stop', index: 1 }),
        JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }),
      ]);

    const antMgr = new ModelManager({ secretResolver: resolver, fetchImpl: antFetch });
    for (const preset of createDefaultLocalModelPresets()) antMgr.registerModel({ ...preset, enabled: true });
    const antRes = await antMgr.chatComplete({
      modelConfigId: 'anthropic-agent',
      messages: [{ role: 'user', content: 'inspect src' }],
    });
    expect(antRes.content).toBe('Claude ');
    expect(antRes.toolCalls).toEqual([{ id: 'tu_1', name: 'list_files', arguments: { dir: 'src' } }]);

    const gemFetch: typeof fetch = async () =>
      sseResponse([
        JSON.stringify({
          candidates: [{
            finishReason: 'STOP',
            content: {
              parts: [
                { text: 'Gemini ' },
                { functionCall: { name: 'search_code', args: { query: 'auth' } } },
              ],
            },
          }],
        }),
      ]);

    const gemMgr = new ModelManager({ secretResolver: resolver, fetchImpl: gemFetch });
    for (const preset of createDefaultLocalModelPresets()) gemMgr.registerModel({ ...preset, enabled: true });
    const gemRes = await gemMgr.chatComplete({
      modelConfigId: 'gemini-agent',
      messages: [{ role: 'user', content: 'find auth' }],
    });
    expect(gemRes.content).toBe('Gemini ');
    expect(gemRes.toolCalls).toEqual([{ id: 'gemini_call_1', name: 'search_code', arguments: { query: 'auth' } }]);
  });

  it('retries transient 429 failures, tests connections, and falls back to configured backup model', async () => {
    let attempts = 0;
    const retryFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'qwen2.5-coder' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      attempts += 1;
      if (attempts === 1) {
        return new Response('rate limited', { status: 429 });
      }
      return sseResponse([
        JSON.stringify({ choices: [{ delta: { content: 'Recovered' }, finish_reason: 'stop' }] }),
        '[DONE]',
      ]);
    };

    const manager = new ModelManager({
      secretResolver: new CompositeSecretResolver({}),
      fetchImpl: retryFetch,
      maxRetries: 1,
      retryDelayMs: 5,
    });
    for (const preset of createDefaultLocalModelPresets()) manager.registerModel(preset);

    const probe = await manager.testConnection('lmstudio-chat');
    expect(probe.ok).toBe(true);
    expect(probe.discoveredModels).toBe(1);

    const recovered = await manager.chatComplete({
      modelConfigId: 'lmstudio-chat',
      messages: [{ role: 'user', content: 'ping' }],
    });
    expect(recovered.content).toBe('Recovered');
    expect(attempts).toBe(2);

    // Verify fallback when primary refuses connection (500 after retries)
    const fallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/api/chat')) {
        return ndjsonResponse([{ message: { content: 'Fallback Ollama' }, done: true }]);
      }
      return new Response('upstream error', { status: 500 });
    };

    const fbManager = new ModelManager({
      secretResolver: new CompositeSecretResolver({}),
      fetchImpl: fallbackFetch,
      maxRetries: 0,
    });
    fbManager.registerModel({
      id: 'primary-broken',
      name: 'Primary Broken',
      provider: 'lmstudio',
      modelId: 'bad-model',
      role: 'chat',
      baseUrl: 'http://127.0.0.1:1234/v1',
      fallbackModelConfigId: 'ollama-backup',
      contextWindow: 8192,
      isLocal: true,
      enabled: true,
    });
    fbManager.registerModel({
      id: 'ollama-backup',
      name: 'Backup Ollama',
      provider: 'ollama',
      modelId: 'qwen2.5-coder:7b',
      role: 'chat',
      baseUrl: 'http://127.0.0.1:11434',
      contextWindow: 8192,
      isLocal: true,
      enabled: true,
    });

    const fbRes = await fbManager.chatComplete({
      modelConfigId: 'primary-broken',
      messages: [{ role: 'user', content: 'hello' }],
    });
    expect(fbRes.content).toBe('Fallback Ollama');
    expect(fbRes.provider).toBe('ollama');
  });
});
