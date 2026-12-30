import React, { useState } from 'react';
import type {
  ConversationRecord,
  DiscoveredModel,
  InteractionMode,
  ModelConfig,
  ModelRole,
  ModelTestResult,
  ProposedPatch,
  ProviderKind,
  ToolCallRequest,
} from '@brexcode/shared-types';
import {
  Check,
  Copy,
  GitCompare,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  HoverBorderGradientButton,
  StatefulButton,
} from './aceternity.js';

export * from './aceternity.js';

export interface ModeSwitcherProps {
  mode: InteractionMode;
  onChange: (mode: InteractionMode) => void;
}

const MODES: Array<{ id: InteractionMode; label: string; hint: string }> = [
  { id: 'ask', label: 'Ask', hint: 'Read-only repository questions' },
  { id: 'edit', label: 'Edit', hint: 'Scoped file diffs for review' },
  { id: 'agent', label: 'Agent', hint: 'Multi-file edits and verified tests' },
];

export function ModeSwitcher({ mode, onChange }: ModeSwitcherProps): React.JSX.Element {
  return (
    <div
      className="inline-flex h-8 items-center rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] p-0.5"
      role="tablist"
      aria-label="AI Mode"
    >
      {MODES.map((m) => {
        const active = m.id === mode;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={m.hint}
            onClick={() => onChange(m.id)}
            className={`h-7 rounded-[6px] px-2 text-[12px] font-medium transition-colors duration-150 ${
              active
                ? 'bg-[#222226] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'text-[#85858b] hover:text-[#ededed]'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ModelSelectorProps {
  models: ModelConfig[];
  selectedModelId: string;
  localOnlyMode: boolean;
  onSelect: (modelId: string) => void;
}

export function ModelSelector({
  models,
  selectedModelId,
  localOnlyMode,
  onSelect,
}: ModelSelectorProps): React.JSX.Element {
  return (
    <select
      aria-label="Model selector"
      value={selectedModelId}
      onChange={(e) => onSelect(e.target.value)}
      className="h-8 w-full rounded-[8px] border border-[#ededed]/[0.08] bg-[#19191c] px-2.5 text-[12px] text-[#ededed] outline-none transition-colors duration-150 focus:border-[#3b82f6] focus:outline-none"
    >
      {models.map((m) => {
        const blocked = localOnlyMode && !m.isLocal;
        return (
          <option key={m.id} value={m.id} disabled={blocked || !m.enabled}>
            {m.isLocal ? 'Local · ' : 'Cloud · '}
            {m.name} ({m.modelId})
          </option>
        );
      })}
    </select>
  );
}

export interface PatchCardProps {
  patch: ProposedPatch;
  onApply: (patch: ProposedPatch) => void;
  onRollback?: (patch: ProposedPatch) => void;
  onInspectDiff: (patch: ProposedPatch) => void;
}

export function PatchCard({
  patch,
  onApply,
  onRollback,
  onInspectDiff,
}: PatchCardProps): React.JSX.Element {
  const statusColor =
    patch.state === 'verified'
      ? 'text-[#4cc38a]'
      : patch.state === 'applied'
        ? 'text-[#3b82f6]'
        : 'text-[#a1a1a6]';

  return (
    <div className="rounded-[12px] border border-[#ededed]/[0.08] bg-[#19191c] p-3 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[#ededed]">{patch.relativePath}</span>
        <span className={`font-mono text-[12px] capitalize tabular-nums ${statusColor}`}>
          {patch.state}
        </span>
      </div>
      <pre className="mt-2 max-h-36 overflow-auto rounded-[8px] border border-[#ededed]/[0.06] bg-[#111113] p-2.5 font-mono text-[12px] leading-5 text-[#a1a1a6]">
        {patch.unifiedDiff}
      </pre>
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onInspectDiff(patch)}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#ededed]/10 bg-[#222226] px-2.5 text-[12px] text-[#ededed] transition-colors duration-150 hover:bg-[#2a2a2f]"
        >
          <GitCompare size={14} strokeWidth={1.5} className="text-[#85858b]" />
          <span>Inspect Diff</span>
        </button>
        {patch.state === 'generated' && (
          <StatefulButton onClick={() => onApply(patch)}>Apply Patch</StatefulButton>
        )}
        {(patch.state === 'applied' || patch.state === 'verified') && onRollback && (
          <button
            type="button"
            onClick={() => onRollback(patch)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#e5484d]/30 bg-[#e5484d]/10 px-2.5 text-[12px] text-[#e5484d] transition-colors duration-150 hover:bg-[#e5484d]/20"
          >
            <RotateCcw size={14} strokeWidth={1.5} />
            <span>Rollback</span>
          </button>
        )}
      </div>
    </div>
  );
}

export interface ApprovalPromptProps {
  requestId: string;
  summary: string;
  toolCall?: ToolCallRequest;
  onApprove: (requestId: string) => void;
  onDeny: (requestId: string) => void;
}

export function ApprovalPrompt({
  requestId,
  summary,
  toolCall,
  onApprove,
  onDeny,
}: ApprovalPromptProps): React.JSX.Element {
  return (
    <div className="rounded-[12px] border border-[#d99b26]/30 bg-[#19191c] p-3 text-[13px] text-[#ededed]">
      <div className="flex items-center gap-2 font-medium text-[#d99b26]">
        <ShieldAlert size={16} strokeWidth={1.5} />
        <span>Permission required</span>
      </div>
      <p className="mt-1.5 text-[#a1a1a6]">{summary}</p>
      {toolCall && (
        <pre className="mt-2 overflow-x-auto rounded-[8px] border border-[#ededed]/[0.06] bg-[#111113] p-2.5 font-mono text-[12px] text-[#a1a1a6]">
          {toolCall.name}({JSON.stringify(toolCall.arguments)})
        </pre>
      )}
      <div className="mt-3 flex items-center gap-2">
        <HoverBorderGradientButton onClick={() => onApprove(requestId)}>
          Approve Once
        </HoverBorderGradientButton>
        <button
          type="button"
          onClick={() => onDeny(requestId)}
          className="inline-flex h-8 items-center rounded-[8px] border border-[#ededed]/10 bg-[#222226] px-3 text-[12px] text-[#a1a1a6] transition-colors duration-150 hover:text-[#ededed]"
        >
          Deny
        </button>
      </div>
    </div>
  );
}

export interface MarkdownMessageProps {
  content: string;
}

type MarkdownBlock =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'paragraph'; text: string };

function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const fence = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1]?.length ?? 1, text: heading[2] ?? '' });
      i += 1;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (/^\s*[-*]\s+/.test(lines[i] ?? '') || /^\s*\d+\.\s+/.test(lines[i] ?? ''))
      ) {
        items.push((lines[i] ?? '').replace(/^\s*(?:[-*]|\d+\.)\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !(lines[i] ?? '').startsWith('```') &&
      !/^(#{1,3})\s+/.test(lines[i] ?? '') &&
      !/^\s*[-*]\s+/.test(lines[i] ?? '')
    ) {
      paraLines.push(lines[i] ?? '');
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded-[4px] bg-[#222226] px-1.5 py-0.5 font-mono text-[12px] text-[#ededed]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-medium text-[#ededed]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false);

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  return (
    <div className="my-2 overflow-hidden rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113]">
      <div className="flex h-8 items-center justify-between border-b border-[#ededed]/[0.06] bg-[#19191c] px-3 text-[12px] text-[#85858b]">
        <span className="font-mono">{lang}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[12px] text-[#a1a1a6] transition-colors duration-150 hover:bg-[#222226] hover:text-[#ededed]"
        >
          {copied ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-5 text-[#ededed]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownMessage({ content }: MarkdownMessageProps): React.JSX.Element {
  const blocks = parseMarkdownBlocks(content);
  return (
    <div className="space-y-2 text-[13px] leading-5 text-[#ededed]">
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return <CodeBlockCard key={idx} lang={block.lang} code={block.code} />;
        }
        if (block.type === 'heading') {
          return (
            <div key={idx} className="pt-1 text-[14px] font-medium text-[#ededed]">
              {renderInlineFormatting(block.text)}
            </div>
          );
        }
        if (block.type === 'list') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-4 text-[#a1a1a6]">
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineFormatting(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap text-[#ededed]">
            {renderInlineFormatting(block.text)}
          </p>
        );
      })}
    </div>
  );
}

export interface ConversationDrawerProps {
  conversations: ConversationRecord[];
  activeConversationId?: string;
  onSelect: (conversationId: string) => void;
  onCreate: () => void;
  onDelete: (conversationId: string) => void;
}

export function ConversationDrawer({
  conversations,
  activeConversationId,
  onSelect,
  onCreate,
  onDelete,
}: ConversationDrawerProps): React.JSX.Element {
  return (
    <div className="border-b border-[#ededed]/[0.08] bg-[#161618] p-4 text-[13px]">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-medium text-[#ededed] tabular-nums">
          Conversations ({conversations.length})
        </span>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-[#ededed] px-2.5 text-[12px] font-medium text-[#111113] transition-opacity duration-150 hover:opacity-90"
        >
          <Plus size={14} strokeWidth={1.75} />
          <span>New chat</span>
        </button>
      </div>
      <div className="max-h-40 space-y-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="py-1 text-[12px] text-[#85858b]">No saved conversations</div>
        ) : (
          conversations.map((c) => {
            const active = c.id === activeConversationId;
            return (
              <div
                key={c.id}
                className={`flex h-8 items-center justify-between rounded-[8px] px-2.5 transition-colors duration-150 ${
                  active
                    ? 'bg-[#222226] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                    : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  className="flex flex-1 items-center gap-2 truncate text-left"
                >
                  <span className="rounded-[4px] bg-[#111113] px-1.5 py-0.5 font-mono text-[11px] capitalize text-[#85858b]">
                    {c.mode}
                  </span>
                  <span className="truncate">{c.title}</span>
                </button>
                <button
                  type="button"
                  title="Delete conversation"
                  aria-label="Delete conversation"
                  onClick={() => onDelete(c.id)}
                  className="ml-2 inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[#85858b] transition-colors duration-150 hover:bg-[#222226] hover:text-[#e5484d]"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export interface ModelSettingsPanelProps {
  models: ModelConfig[];
  localOnlyMode: boolean;
  credentialStatus: Record<string, boolean>;
  discoveredModels: DiscoveredModel[];
  testResult?: ModelTestResult | null;
  onToggleLocalOnly: (enabled: boolean) => void;
  onRegisterModel: (config: ModelConfig) => void;
  onDeleteModel: (id: string) => void;
  onDiscoverModels: (provider: ProviderKind, baseUrl?: string, credentialRef?: string) => void;
  onTestModel: (config: ModelConfig) => void;
  onSaveCredential: (credentialRef: string, secret: string) => void;
}

const PROVIDER_DEFAULTS: Record<
  ProviderKind,
  { baseUrl: string; modelId: string; isLocal: boolean; ref?: string }
> = {
  lmstudio: {
    baseUrl: 'http://127.0.0.1:1234/v1',
    modelId: 'qwen2.5-coder-7b-instruct',
    isLocal: true,
  },
  ollama: {
    baseUrl: 'http://127.0.0.1:11434',
    modelId: 'qwen2.5-coder:7b',
    isLocal: true,
  },
  'openai-compatible': {
    baseUrl: 'http://127.0.0.1:1234/v1',
    modelId: 'local-model',
    isLocal: true,
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    modelId: 'gpt-4o',
    isLocal: false,
    ref: 'os:openai',
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com/v1',
    modelId: 'claude-sonnet-4-20250514',
    isLocal: false,
    ref: 'os:anthropic',
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelId: 'gemini-2.5-pro',
    isLocal: false,
    ref: 'os:gemini',
  },
};

const MODEL_ROLES: ModelRole[] = [
  'chat',
  'coding',
  'agent',
  'autocomplete',
  'embeddings',
  'code_review',
];

export function ModelSettingsPanel({
  models,
  localOnlyMode,
  credentialStatus,
  discoveredModels,
  testResult,
  onToggleLocalOnly,
  onRegisterModel,
  onDeleteModel,
  onDiscoverModels,
  onTestModel,
  onSaveCredential,
}: ModelSettingsPanelProps): React.JSX.Element {
  const [provider, setProvider] = useState<ProviderKind>('lmstudio');
  const [name, setName] = useState('Custom Model');
  const [baseUrl, setBaseUrl] = useState(PROVIDER_DEFAULTS.lmstudio.baseUrl);
  const [modelId, setModelId] = useState(PROVIDER_DEFAULTS.lmstudio.modelId);
  const [role, setRole] = useState<ModelRole>('chat');
  const [credentialRef, setCredentialRef] = useState('os:openai');
  const [secretInput, setSecretInput] = useState('');
  const [temperature, setTemperature] = useState('0.2');

  function handleProviderChange(next: ProviderKind): void {
    setProvider(next);
    const preset = PROVIDER_DEFAULTS[next];
    setBaseUrl(preset.baseUrl);
    setModelId(preset.modelId);
    if (preset.ref) setCredentialRef(preset.ref);
  }

  function handleSaveModel(): void {
    const isLocal =
      PROVIDER_DEFAULTS[provider].isLocal &&
      (baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost'));
    onRegisterModel({
      id: `${provider}-${role}-${Date.now()}`,
      name: name.trim() || `${provider} (${modelId})`,
      provider,
      modelId: modelId.trim(),
      role,
      baseUrl: baseUrl.trim(),
      ...(isLocal ? {} : { credentialRef: credentialRef.trim() }),
      contextWindow: isLocal ? 16384 : 128000,
      temperature: Number(temperature) || 0.2,
      isLocal,
      enabled: true,
    });
  }

  return (
    <div className="max-h-96 space-y-4 overflow-y-auto border-b border-[#ededed]/[0.08] bg-[#161618] p-4 text-[12px]">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#ededed]">
          Model &amp; Credential Manager
        </span>
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#a1a1a6]">
          <input
            type="checkbox"
            checked={localOnlyMode}
            onChange={(e) => onToggleLocalOnly(e.target.checked)}
            className="accent-[#3b82f6]"
          />
          <span>Local only</span>
        </label>
      </div>

      <div className="space-y-1.5">
        {models.map((m) => {
          const hasKey = !m.credentialRef || Boolean(credentialStatus[m.credentialRef]);
          return (
            <div
              key={m.id}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ededed]/[0.06] bg-[#19191c] px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 truncate font-medium text-[#ededed]">
                  <span className="truncate">{m.name}</span>
                  <span className="font-mono text-[11px] text-[#85858b]">{m.role}</span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-[#85858b]">
                  {m.provider} · {m.modelId} ·{' '}
                  {m.isLocal ? 'Local' : hasKey ? 'Key ready' : 'Key missing'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatefulButton
                  className="h-7 px-2 text-[11px]"
                  onClick={() => onTestModel(m)}
                >
                  Test
                </StatefulButton>
                <button
                  type="button"
                  onClick={() => onRegisterModel({ ...m, enabled: !m.enabled })}
                  className={`h-7 rounded-[6px] px-2 font-mono text-[11px] transition-colors duration-150 ${
                    m.enabled
                      ? 'bg-[#4cc38a]/15 text-[#4cc38a]'
                      : 'bg-[#222226] text-[#85858b]'
                  }`}
                >
                  {m.enabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  title="Delete model"
                  aria-label="Delete model"
                  onClick={() => onDeleteModel(m.id)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#85858b] hover:bg-[#222226] hover:text-[#e5484d]"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {testResult && (
        <div
          className={`rounded-[8px] border px-3 py-2 text-[12px] tabular-nums ${
            testResult.ok
              ? 'border-[#4cc38a]/30 bg-[#4cc38a]/10 text-[#4cc38a]'
              : 'border-[#e5484d]/30 bg-[#e5484d]/10 text-[#e5484d]'
          }`}
        >
          {testResult.ok
            ? `Connected (${testResult.provider}) in ${testResult.latencyMs}ms · ${testResult.discoveredModels ?? 0} models`
            : `Connection failed (${testResult.latencyMs}ms): ${testResult.error}`}
        </div>
      )}

      <div className="space-y-2.5 rounded-[12px] border border-[#ededed]/[0.08] bg-[#19191c] p-3">
        <div className="text-[13px] font-medium text-[#ededed]">Add provider or model</div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Provider kind"
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as ProviderKind)}
            className="h-8 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2 text-[12px] text-[#ededed]"
          >
            <option value="lmstudio">LM Studio</option>
            <option value="ollama">Ollama</option>
            <option value="openai-compatible">OpenAI-Compatible</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Google Gemini</option>
          </select>
          <select
            aria-label="Model role"
            value={role}
            onChange={(e) => setRole(e.target.value as ModelRole)}
            className="h-8 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2 text-[12px] text-[#ededed]"
          >
            {MODEL_ROLES.map((r) => (
              <option key={r} value={r}>
                role: {r}
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Display name"
          className="h-8 w-full rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 text-[12px] text-[#ededed]"
        />
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="Endpoint URL"
          className="h-8 w-full rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 font-mono text-[12px] text-[#ededed]"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            placeholder="Model identifier"
            className="h-8 flex-1 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 font-mono text-[12px] text-[#ededed]"
          />
          <StatefulButton onClick={() => onDiscoverModels(provider, baseUrl, credentialRef)}>
            Discover
          </StatefulButton>
        </div>

        {discoveredModels.length > 0 && (
          <select
            aria-label="Discovered models"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="h-8 w-full rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2 text-[12px] text-[#ededed]"
          >
            {discoveredModels.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.id})
              </option>
            ))}
          </select>
        )}

        {!PROVIDER_DEFAULTS[provider].isLocal && (
          <div className="space-y-2 border-t border-[#ededed]/[0.06] pt-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={credentialRef}
                onChange={(e) => setCredentialRef(e.target.value)}
                placeholder="os:openai"
                className="h-8 w-28 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2 font-mono text-[12px] text-[#ededed]"
              />
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="API key (OS vault)"
                className="h-8 flex-1 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 text-[12px] text-[#ededed]"
              />
              <StatefulButton
                onClick={() => {
                  if (secretInput.trim() && credentialRef.trim()) {
                    onSaveCredential(credentialRef.trim(), secretInput.trim());
                    setSecretInput('');
                  }
                }}
              >
                Save key
              </StatefulButton>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <label className="flex items-center gap-2 text-[12px] text-[#a1a1a6]">
            <span>Temperature</span>
            <input
              type="text"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              className="h-7 w-14 rounded-[6px] border border-[#ededed]/[0.08] bg-[#111113] px-2 font-mono text-[12px] tabular-nums text-[#ededed]"
            />
          </label>
          <HoverBorderGradientButton onClick={handleSaveModel}>Save model</HoverBorderGradientButton>
        </div>
      </div>
    </div>
  );
}

export * from './cline/index.js';
