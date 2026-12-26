import { validateEndpointUrl, type SecretResolver } from '@brexcode/config';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  DiscoveredModel,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelConfig,
  ModelRole,
  ModelTestResult,
  ProviderKind,
  StreamChunk,
} from '@brexcode/shared-types';
import { AnthropicProvider } from './anthropic.js';
import { GeminiProvider } from './gemini.js';
import { OllamaProvider } from './ollama.js';
import { OpenAICompatibleProvider } from './openai-compatible.js';
import { getProviderCapabilities, type ModelProvider, type ProviderCallOptions } from './types.js';

export * from './anthropic.js';
export * from './gemini.js';
export * from './ollama.js';
export * from './openai-compatible.js';
export * from './types.js';

export interface ModelManagerOptions {
  secretResolver: SecretResolver;
  localOnlyMode?: boolean;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  retryDelayMs?: number;
}

export class ModelManager {
  private readonly providers = new Map<ProviderKind, ModelProvider>();
  private readonly configs = new Map<string, ModelConfig>();
  private localOnlyMode: boolean;
  private readonly secretResolver: SecretResolver;
  private readonly fetchImpl?: typeof fetch;
  private readonly maxRetries?: number;
  private readonly retryDelayMs?: number;

  constructor(options: ModelManagerOptions) {
    this.secretResolver = options.secretResolver;
    this.localOnlyMode = options.localOnlyMode ?? false;
    this.fetchImpl = options.fetchImpl;
    this.maxRetries = options.maxRetries;
    this.retryDelayMs = options.retryDelayMs;

    this.registerProvider(new OpenAICompatibleProvider('lmstudio'));
    this.registerProvider(new OpenAICompatibleProvider('openai'));
    this.registerProvider(new OpenAICompatibleProvider('openai-compatible'));
    this.registerProvider(new OllamaProvider());
    this.registerProvider(new AnthropicProvider());
    this.registerProvider(new GeminiProvider());
  }

  setLocalOnlyMode(enabled: boolean): void {
    this.localOnlyMode = enabled;
  }

  isLocalOnlyMode(): boolean {
    return this.localOnlyMode;
  }

  registerProvider(provider: ModelProvider): void {
    this.providers.set(provider.kind, provider);
  }

  registerModel(config: ModelConfig): void {
    if (config.baseUrl) {
      validateEndpointUrl(config.baseUrl, config.isLocal);
    }
    this.configs.set(config.id, {
      ...config,
      capabilities: config.capabilities ?? getProviderCapabilities(config.provider),
    });
  }

  unregisterModel(id: string): boolean {
    return this.configs.delete(id);
  }

  listConfiguredModels(): ModelConfig[] {
    return Array.from(this.configs.values());
  }

  resolveModelForRequest(request: { modelConfigId?: string; role?: ModelRole }): ModelConfig {
    if (request.modelConfigId) {
      const explicit = this.configs.get(request.modelConfigId);
      if (!explicit) {
        throw new Error(`Model configuration not found: ${request.modelConfigId}`);
      }
      this.assertAllowed(explicit);
      return explicit;
    }

    const role = request.role ?? 'chat';
    const candidates = Array.from(this.configs.values()).filter(
      (cfg) => cfg.enabled && cfg.role === role && (!this.localOnlyMode || cfg.isLocal)
    );
    const selected = candidates[0] ?? Array.from(this.configs.values()).find((cfg) => cfg.enabled && (!this.localOnlyMode || cfg.isLocal));
    if (!selected) {
      throw new Error(`No enabled model configuration available for role "${role}" (localOnly=${this.localOnlyMode}).`);
    }
    this.assertAllowed(selected);
    return selected;
  }

  private assertAllowed(config: ModelConfig): void {
    if (!config.enabled) {
      throw new Error(`Model configuration "${config.id}" is disabled.`);
    }
    if (this.localOnlyMode && !config.isLocal) {
      throw new Error(`Cloud model "${config.id}" (${config.provider}) blocked while local-only mode is enabled.`);
    }
  }

  private async resolveCallOptions(config: Pick<ModelConfig, 'credentialRef' | 'timeoutMs'>): Promise<ProviderCallOptions> {
    const apiKey = config.credentialRef ? await this.secretResolver.resolve(config.credentialRef) : undefined;
    return {
      apiKey,
      fetchImpl: this.fetchImpl,
      timeoutMs: config.timeoutMs,
      maxRetries: this.maxRetries,
      retryDelayMs: this.retryDelayMs,
    };
  }

  async testConnection(configOrId: ModelConfig | string): Promise<ModelTestResult> {
    const config =
      typeof configOrId === 'string'
        ? this.configs.get(configOrId)
        : configOrId;
    if (!config) {
      throw new Error(`Model configuration not found: ${String(configOrId)}`);
    }
    const start = Date.now();
    try {
      this.assertAllowed({ ...config, enabled: true });
      const discovered = await this.discoverModels(config.provider, config.baseUrl, config.credentialRef);
      return {
        ok: true,
        provider: config.provider,
        modelId: config.modelId,
        latencyMs: Date.now() - start,
        discoveredModels: discovered.length,
      };
    } catch (err) {
      return {
        ok: false,
        provider: config.provider,
        modelId: config.modelId,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async discoverModels(
    providerKind: ProviderKind,
    baseUrl?: string,
    credentialRef?: string
  ): Promise<DiscoveredModel[]> {
    const provider = this.providers.get(providerKind);
    if (!provider) {
      throw new Error(`Unsupported provider: ${providerKind}`);
    }
    const callOptions = await this.resolveCallOptions({ credentialRef });
    return provider.listModels({ provider: providerKind, baseUrl }, callOptions);
  }

  private resolveFallbackConfig(primary: ModelConfig): ModelConfig | undefined {
    if (primary.fallbackModelConfigId) {
      const explicit = this.configs.get(primary.fallbackModelConfigId);
      if (explicit && explicit.enabled && (!this.localOnlyMode || explicit.isLocal)) {
        return explicit;
      }
    }
    return undefined;
  }

  async *chatStream(request: ChatCompletionRequest): AsyncIterable<StreamChunk> {
    const config = this.resolveModelForRequest({
      modelConfigId: request.modelConfigId,
      role: request.role,
    });
    const provider = this.providers.get(config.provider);
    if (!provider) {
      throw new Error(`Provider not registered: ${config.provider}`);
    }

    let emittedAny = false;
    try {
      const callOptions = await this.resolveCallOptions(config);
      for await (const chunk of provider.chatStream(config, request, callOptions)) {
        if (chunk.type === 'text_delta' || chunk.type === 'tool_call') {
          emittedAny = true;
        }
        yield chunk;
      }
    } catch (err) {
      const isAbort = request.signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      const fallback = !emittedAny && !isAbort ? this.resolveFallbackConfig(config) : undefined;
      if (!fallback) throw err;
      const fallbackProvider = this.providers.get(fallback.provider);
      if (!fallbackProvider) throw err;
      const fallbackOptions = await this.resolveCallOptions(fallback);
      yield* fallbackProvider.chatStream(fallback, request, fallbackOptions);
    }
  }

  async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const config = this.resolveModelForRequest({
      modelConfigId: request.modelConfigId,
      role: request.role,
    });
    const provider = this.providers.get(config.provider);
    if (!provider) {
      throw new Error(`Provider not registered: ${config.provider}`);
    }

    try {
      const callOptions = await this.resolveCallOptions(config);
      return await provider.chatComplete(config, request, callOptions);
    } catch (err) {
      const isAbort = request.signal?.aborted || (err instanceof Error && err.name === 'AbortError');
      const fallback = !isAbort ? this.resolveFallbackConfig(config) : undefined;
      if (!fallback) throw err;
      const fallbackProvider = this.providers.get(fallback.provider);
      if (!fallbackProvider) throw err;
      const fallbackOptions = await this.resolveCallOptions(fallback);
      return await fallbackProvider.chatComplete(fallback, request, fallbackOptions);
    }
  }

  async embed(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    const config = this.resolveModelForRequest({
      modelConfigId: request.modelConfigId,
      role: 'embeddings',
    });
    const provider = this.providers.get(config.provider);
    if (!provider?.embed) {
      throw new Error(`Provider "${config.provider}" does not support embeddings.`);
    }
    const callOptions = await this.resolveCallOptions(config);
    return provider.embed(config, request, callOptions);
  }
}

export function createDefaultLocalModelPresets(): ModelConfig[] {
  return [
    {
      id: 'lmstudio-chat',
      name: 'LM Studio (Local OpenAI-Compatible)',
      provider: 'lmstudio',
      modelId: 'qwen2.5-coder-7b-instruct',
      role: 'chat',
      baseUrl: 'http://127.0.0.1:1234/v1',
      contextWindow: 16384,
      temperature: 0.2,
      timeoutMs: 60_000,
      capabilities: getProviderCapabilities('lmstudio'),
      isLocal: true,
      enabled: true,
    },
    {
      id: 'ollama-chat',
      name: 'Ollama (Local)',
      provider: 'ollama',
      modelId: 'qwen2.5-coder:7b',
      role: 'chat',
      baseUrl: 'http://127.0.0.1:11434',
      contextWindow: 16384,
      temperature: 0.2,
      timeoutMs: 60_000,
      capabilities: getProviderCapabilities('ollama'),
      isLocal: true,
      enabled: true,
    },
    {
      id: 'ollama-autocomplete',
      name: 'Ollama Fast Autocomplete (Local)',
      provider: 'ollama',
      modelId: 'qwen2.5-coder:1.5b',
      role: 'autocomplete',
      baseUrl: 'http://127.0.0.1:11434',
      contextWindow: 4096,
      maxOutputTokens: 160,
      temperature: 0.05,
      timeoutMs: 8_000,
      capabilities: getProviderCapabilities('ollama'),
      isLocal: true,
      enabled: true,
    },
    {
      id: 'ollama-embeddings',
      name: 'Ollama Nomic Embeddings (Local)',
      provider: 'ollama',
      modelId: 'nomic-embed-text',
      role: 'embeddings',
      baseUrl: 'http://127.0.0.1:11434',
      contextWindow: 8192,
      timeoutMs: 30_000,
      capabilities: getProviderCapabilities('ollama'),
      isLocal: true,
      enabled: true,
    },
    {
      id: 'openai-agent',
      name: 'OpenAI GPT-4o (Cloud)',
      provider: 'openai',
      modelId: 'gpt-4o',
      role: 'agent',
      baseUrl: 'https://api.openai.com/v1',
      credentialRef: 'env:OPENAI_API_KEY',
      contextWindow: 128000,
      temperature: 0.2,
      timeoutMs: 90_000,
      capabilities: getProviderCapabilities('openai'),
      isLocal: false,
      enabled: false,
    },
    {
      id: 'anthropic-agent',
      name: 'Anthropic Claude Sonnet (Cloud)',
      provider: 'anthropic',
      modelId: 'claude-sonnet-4-20250514',
      role: 'agent',
      baseUrl: 'https://api.anthropic.com/v1',
      credentialRef: 'env:ANTHROPIC_API_KEY',
      contextWindow: 200000,
      temperature: 0.2,
      timeoutMs: 90_000,
      capabilities: getProviderCapabilities('anthropic'),
      isLocal: false,
      enabled: false,
    },
    {
      id: 'gemini-agent',
      name: 'Google Gemini 2.5 Pro (Cloud)',
      provider: 'gemini',
      modelId: 'gemini-2.5-pro',
      role: 'agent',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      credentialRef: 'env:GEMINI_API_KEY',
      contextWindow: 1000000,
      temperature: 0.2,
      timeoutMs: 90_000,
      capabilities: getProviderCapabilities('gemini'),
      isLocal: false,
      enabled: false,
    },
  ];
}
