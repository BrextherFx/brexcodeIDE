export type InteractionMode = 'ask' | 'edit' | 'agent';

export type ProviderKind =
  | 'lmstudio'
  | 'ollama'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openai-compatible';

export type ModelRole =
  | 'autocomplete'
  | 'chat'
  | 'coding'
  | 'agent'
  | 'embeddings'
  | 'code_review';

export interface ProviderCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  embeddings: boolean;
}

export type PermissionPolicy = 'allow' | 'review' | 'ask' | 'deny';

export type PatchLifecycleState = 'generated' | 'applied' | 'verified';

export type AgentRunStatus =
  | 'pending'
  | 'planning'
  | 'executing'
  | 'awaiting_approval'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ModelConfig {
  id: string;
  name: string;
  provider: ProviderKind;
  modelId: string;
  role: ModelRole;
  baseUrl?: string;
  /** Opaque reference to OS keychain or env variable; never store raw secrets in SQLite. */
  credentialRef?: string;
  contextWindow: number;
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  fallbackModelConfigId?: string;
  capabilities?: ProviderCapabilities;
  isLocal: boolean;
  enabled: boolean;
}

export interface ModelTestResult {
  ok: boolean;
  provider: ProviderKind;
  modelId: string;
  latencyMs: number;
  discoveredModels?: number;
  error?: string;
}

export interface WorkspaceFileEntry {
  relativePath: string;
  language: string;
  sizeBytes: number;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  provider: ProviderKind;
  contextWindow?: number;
}

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ToolCallRequest {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolCallResult {
  toolCallId: string;
  name: string;
  ok: boolean;
  output: string;
  truncated?: boolean;
  durationMs?: number;
  requiresApproval?: boolean;
}

export interface ChatMessage {
  id?: string;
  role: MessageRole;
  content: string;
  toolCalls?: ToolCallRequest[];
  toolCallId?: string;
  name?: string;
  modelId?: string;
  usage?: TokenUsage;
  createdAt?: string;
}

export interface ToolJsonSchema {
  type: 'object';
  properties: Record<string, { type: string; description?: string; enum?: string[]; items?: { type: string } }>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolJsonSchema;
  defaultPolicy: PermissionPolicy;
  timeoutMs: number;
  maxOutputBytes: number;
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface ChatCompletionRequest {
  modelConfigId?: string;
  role?: ModelRole;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export type StreamChunk =
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_call'; toolCall: ToolCallRequest }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'done'; finishReason: string };

export interface ChatCompletionResponse {
  content: string;
  toolCalls: ToolCallRequest[];
  usage?: TokenUsage;
  finishReason: string;
  modelId: string;
  provider: ProviderKind;
}

export interface EmbeddingRequest {
  texts: string[];
  modelConfigId?: string;
  signal?: AbortSignal;
}

export interface EmbeddingResponse {
  vectors: number[][];
  modelId: string;
  dimensions: number;
}

export interface WorkspaceRecord {
  id: string;
  rootPath: string;
  name: string;
  createdAt: string;
  lastOpenedAt: string;
}

export interface ConversationRecord {
  id: string;
  workspaceId: string;
  title: string;
  mode: InteractionMode;
  modelConfigId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IndexedFileRecord {
  id: string;
  workspaceId: string;
  relativePath: string;
  language: string;
  sha256: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface CodeChunkRecord {
  id: string;
  fileId: string;
  workspaceId: string;
  relativePath: string;
  symbolName?: string;
  symbolKind?: string;
  startLine: number;
  endLine: number;
  content: string;
  sha256: string;
}

export interface RetrievalQuery {
  workspaceId: string;
  query: string;
  activeFilePath?: string;
  limit?: number;
}

export interface RetrievalResult {
  chunk: CodeChunkRecord;
  score: number;
  sources: Array<'lexical' | 'structural' | 'semantic' | 'active_file'>;
}

export interface ProposedPatch {
  id: string;
  relativePath: string;
  originalContent: string;
  proposedContent: string;
  unifiedDiff: string;
  state: PatchLifecycleState;
  verificationCommand?: string;
  verificationSummary?: string;
}

export interface ActiveFileContext {
  relativePath: string;
  language: string;
  content: string;
  selection?: {
    startLine: number;
    endLine: number;
    text: string;
  };
}

export interface AutoApproveConfig {
  enabled: boolean;
  readFiles: boolean;
  editFiles: boolean;
  executeSafeCommands: boolean;
  useMcp: boolean;
}

export interface SystemMetrics {
  cpuPercent: number;
  cpuCores: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramFreeGb: number;
  ramPercent: number;
  gpuPercent: number | null;
  gpuVramUsedGb: number | null;
  gpuVramTotalGb: number | null;
  gpuVramFreeMb: number | null;
  gpuName?: string;
}

export interface LocalServerRuntimeConfig {
  enabled: boolean;
  provider: 'lmstudio' | 'ollama' | 'openai-compatible';
  port: string;
  modelsKeptLoaded: 'all' | 'single' | 'auto_unload';
  serveOnLan: boolean;
}

export type AgentEvent =
  | { type: 'status'; status: AgentRunStatus; detail?: string }
  | { type: 'text_delta'; delta: string }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'tool_start'; toolCall: ToolCallRequest }
  | { type: 'tool_result'; result: ToolCallResult }
  | { type: 'patch_proposed'; patch: ProposedPatch }
  | { type: 'approval_required'; requestId: string; summary: string; toolCall?: ToolCallRequest }
  | { type: 'completed'; summary: string; patches: ProposedPatch[] }
  | { type: 'error'; message: string };
