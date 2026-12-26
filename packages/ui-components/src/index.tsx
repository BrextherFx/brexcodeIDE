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

export interface ModeSwitcherProps {
  mode: InteractionMode;
  onChange: (mode: InteractionMode) => void;
}

const MODES: Array<{ id: InteractionMode; label: string; hint: string }> = [
  { id: 'ask', label: 'Ask', hint: 'Questions & explanations' },
  { id: 'edit', label: 'Edit', hint: 'Modify active file' },
  { id: 'agent', label: 'Agent', hint: 'Multi-file tasks & checks' },
];

export function ModeSwitcher({ mode, onChange }: ModeSwitcherProps): React.JSX.Element {
  return (
    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/90 p-0.5" role="tablist" aria-label="AI Mode">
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
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              active
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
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
      className="w-full rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
    >
      {models.map((m) => {
        const blocked = localOnlyMode && !m.isLocal;
        return (
          <option key={m.id} value={m.id} disabled={blocked || !m.enabled}>
            {m.isLocal ? '[Local]' : '[Cloud]'} {m.name} ({m.modelId})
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

export function PatchCard({ patch, onApply, onRollback, onInspectDiff }: PatchCardProps): React.JSX.Element {
  const badgeColor =
    patch.state === 'verified'
      ? 'bg-emerald-500/20 text-emerald-300'
      : patch.state === 'applied'
        ? 'bg-sky-500/20 text-sky-300'
        : 'bg-amber-500/20 text-amber-300';

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-slate-200">{patch.relativePath}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${badgeColor}`}>
          {patch.state}
        </span>
      </div>
      <pre className="mt-2 max-h-36 overflow-auto rounded bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-300">
        {patch.unifiedDiff}
      </pre>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onInspectDiff(patch)}
          className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
        >
          Inspect Diff
        </button>
        {patch.state === 'generated' && (
          <button
            type="button"
            onClick={() => onApply(patch)}
            className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
          >
            Apply Patch
          </button>
        )}
        {(patch.state === 'applied' || patch.state === 'verified') && onRollback && (
          <button
            type="button"
            onClick={() => onRollback(patch)}
            className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/40"
          >
            Rollback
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
    <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-100">
      <div className="font-semibold text-amber-300">Permission Required</div>
      <p className="mt-1 text-amber-100/90">{summary}</p>
      {toolCall && (
        <pre className="mt-2 overflow-x-auto rounded bg-slate-950/80 p-2 font-mono text-[11px] text-slate-300">
          {toolCall.name}({JSON.stringify(toolCall.arguments)})
        </pre>
      )}
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => onApprove(requestId)}
          className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
        >
          Approve Once
        </button>
        <button
          type="button"
          onClick={() => onDeny(requestId)}
          className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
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
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i] ?? '') || /^\s*\d+\.\s+/.test(lines[i] ?? ''))) {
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
        <code key={idx} className="rounded bg-slate-800/90 px-1 py-0.5 font-mono text-[11px] text-sky-300">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-100">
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
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  return (
    <div className="my-2 overflow-hidden rounded-md border border-slate-800 bg-[#070a10]">
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/90 px-2.5 py-1 text-[10px] text-slate-400">
        <span className="font-mono uppercase tracking-wider">{lang}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownMessage({ content }: MarkdownMessageProps): React.JSX.Element {
  const blocks = parseMarkdownBlocks(content);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return <CodeBlockCard key={idx} lang={block.lang} code={block.code} />;
        }
        if (block.type === 'heading') {
          return (
            <div key={idx} className="pt-1 text-xs font-semibold text-sky-300">
              {renderInlineFormatting(block.text)}
            </div>
          );
        }
        if (block.type === 'list') {
          return (
            <ul key={idx} className="list-disc space-y-0.5 pl-4 text-slate-200">
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineFormatting(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap text-slate-200">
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
    <div className="border-b border-slate-800 bg-[#0a0e16] p-2.5 text-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold text-slate-300">Conversations ({conversations.length})</span>
        <button
          type="button"
          onClick={onCreate}
          className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-500"
        >
          + New Chat
        </button>
      </div>
      <div className="max-h-36 space-y-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="py-1 text-[11px] text-slate-500">No saved conversations yet.</div>
        ) : (
          conversations.map((c) => {
            const active = c.id === activeConversationId;
            return (
              <div
                key={c.id}
                className={`flex items-center justify-between rounded px-2 py-1 ${
                  active ? 'bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/30' : 'text-slate-300 hover:bg-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  className="flex-1 truncate text-left"
                >
                  <span className="mr-1.5 rounded bg-slate-800 px-1 py-0.5 text-[9px] uppercase text-slate-400">
                    {c.mode}
                  </span>
                  {c.title}
                </button>
                <button
                  type="button"
                  title="Delete conversation"
                  onClick={() => onDelete(c.id)}
                  className="ml-2 rounded px-1 text-[11px] text-slate-500 hover:bg-rose-950/60 hover:text-rose-300"
                >
                  x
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

const PROVIDER_DEFAULTS: Record<ProviderKind, { baseUrl: string; modelId: string; isLocal: boolean; ref?: string }> = {
  lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', modelId: 'qwen2.5-coder-7b-instruct', isLocal: true },
  ollama: { baseUrl: 'http://127.0.0.1:11434', modelId: 'qwen2.5-coder:7b', isLocal: true },
  'openai-compatible': { baseUrl: 'http://127.0.0.1:1234/v1', modelId: 'local-model', isLocal: true },
  openai: { baseUrl: 'https://api.openai.com/v1', modelId: 'gpt-4o', isLocal: false, ref: 'os:openai' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', modelId: 'claude-sonnet-4-20250514', isLocal: false, ref: 'os:anthropic' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', modelId: 'gemini-2.5-pro', isLocal: false, ref: 'os:gemini' },
};

const MODEL_ROLES: ModelRole[] = ['chat', 'coding', 'agent', 'autocomplete', 'embeddings', 'code_review'];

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
    const isLocal = PROVIDER_DEFAULTS[provider].isLocal && (baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost'));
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
    <div className="max-h-96 space-y-3 overflow-y-auto border-b border-slate-800 bg-[#0a0e16] p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-200">Model & Credential Manager</span>
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
          <input
            type="checkbox"
            checked={localOnlyMode}
            onChange={(e) => onToggleLocalOnly(e.target.checked)}
            className="accent-sky-500"
          />
          Local-only mode
        </label>
      </div>

      <div className="space-y-1.5">
        {models.map((m) => {
          const hasKey = !m.credentialRef || Boolean(credentialStatus[m.credentialRef]);
          return (
            <div key={m.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/70 px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-slate-200">
                  {m.name} <span className="text-[10px] text-sky-400">[{m.role}]</span>
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {m.provider} · {m.modelId} · {m.isLocal ? 'Local' : hasKey ? 'Vault Key OK' : 'Key Missing'}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onTestModel(m)}
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800"
                >
                  Test
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRegisterModel({
                      ...m,
                      enabled: !m.enabled,
                    })
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    m.enabled ? 'bg-emerald-600/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {m.enabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteModel(m.id)}
                  className="rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-rose-300"
                >
                  Del
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {testResult && (
        <div
          className={`rounded border px-2 py-1.5 text-[11px] ${
            testResult.ok
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          {testResult.ok
            ? `Connected (${testResult.provider}) in ${testResult.latencyMs}ms · ${testResult.discoveredModels ?? 0} model(s)`
            : `Connection failed (${testResult.latencyMs}ms): ${testResult.error}`}
        </div>
      )}

      <div className="space-y-2 rounded border border-slate-800 bg-slate-950/80 p-2.5">
        <div className="font-medium text-slate-300">Add Provider / Model</div>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Provider kind"
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as ProviderKind)}
            className="rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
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
            className="rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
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
          className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
        />
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="Endpoint URL"
          className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200"
        />
        <div className="flex gap-1.5">
          <input
            type="text"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            placeholder="Model ID"
            className="flex-1 rounded border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200"
          />
          <button
            type="button"
            onClick={() => onDiscoverModels(provider, baseUrl, credentialRef)}
            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
          >
            Discover
          </button>
        </div>

        {discoveredModels.length > 0 && (
          <select
            aria-label="Discovered models"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="w-full rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-sky-300"
          >
            {discoveredModels.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.id})
              </option>
            ))}
          </select>
        )}

        {!PROVIDER_DEFAULTS[provider].isLocal && (
          <div className="space-y-1.5 border-t border-slate-800/80 pt-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={credentialRef}
                onChange={(e) => setCredentialRef(e.target.value)}
                placeholder="Credential ref (e.g. os:openai)"
                className="w-32 rounded border border-slate-800 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200"
              />
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="API key (stored in OS vault)"
                className="flex-1 rounded border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
              />
              <button
                type="button"
                onClick={() => {
                  if (secretInput.trim() && credentialRef.trim()) {
                    onSaveCredential(credentialRef.trim(), secretInput.trim());
                    setSecretInput('');
                  }
                }}
                className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                Save Key
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <label className="flex items-center gap-1 text-[11px] text-slate-400">
            Temp
            <input
              type="text"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              className="w-12 rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveModel}
            className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
          >
            Save Model
          </button>
        </div>
      </div>
    </div>
  );
}
