import React, { useEffect, useMemo, useState } from 'react';
import type {
  AutoApproveConfig,
  DiscoveredModel,
  LocalServerRuntimeConfig,
  ModelConfig,
  ModelRole,
  ModelTestResult,
  ProviderKind,
  SystemMetrics,
} from '@brexcode/shared-types';
import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileUp,
  Info,
  Keyboard,
  Maximize2,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { HoverBorderGradientButton, StatefulButton } from '../aceternity.js';
import { AutoApproveBar } from './AutoApproveBar.js';

export const DEFAULT_LOCAL_RUNTIME_CONFIG: LocalServerRuntimeConfig = {
  enabled: true,
  provider: 'lmstudio',
  port: '',
  modelsKeptLoaded: 'all',
  serveOnLan: false,
};

const PROVIDER_META: Record<
  ProviderKind,
  { defaultUrl: string; defaultModel: string; defaultPort: string; isLocal: boolean; ref?: string }
> = {
  lmstudio: {
    defaultUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'qwen2.5-coder-7b-instruct',
    defaultPort: '1234',
    isLocal: true,
  },
  ollama: {
    defaultUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5-coder:7b',
    defaultPort: '11434',
    isLocal: true,
  },
  'openai-compatible': {
    defaultUrl: 'http://127.0.0.1:8080/v1',
    defaultModel: 'local-model',
    defaultPort: '8080',
    isLocal: true,
  },
  openai: {
    defaultUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    defaultPort: '',
    isLocal: false,
    ref: 'os:openai',
  },
  anthropic: {
    defaultUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-7-sonnet-latest',
    defaultPort: '',
    isLocal: false,
    ref: 'os:anthropic',
  },
  gemini: {
    defaultUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    defaultPort: '',
    isLocal: false,
    ref: 'os:gemini',
  },
};

const ROLES: ModelRole[] = ['autocomplete', 'chat', 'coding', 'agent', 'embeddings', 'code_review'];

type SettingsSectionId =
  | 'local_server'
  | 'providers'
  | 'agent_behavior'
  | 'appearance'
  | 'shortcuts'
  | 'about';

export interface SettingsCenterPanelProps {
  layout?: 'wide' | 'compact';
  initialSection?: SettingsSectionId;
  models: ModelConfig[];
  localOnlyMode: boolean;
  credentialStatus: Record<string, boolean>;
  discoveredModels: DiscoveredModel[];
  testResult?: ModelTestResult | null;
  systemMetrics: SystemMetrics | null;
  runtime: LocalServerRuntimeConfig;
  autoApprove?: AutoApproveConfig;
  pickedGgufPath?: string | null;
  onToggleLocalOnly: (enabled: boolean) => void;
  onRegisterModel: (config: ModelConfig) => void;
  onDeleteModel: (id: string) => void;
  onDiscoverModels: (provider: ProviderKind, baseUrl?: string, credentialRef?: string) => void;
  onTestModel: (config: ModelConfig) => void;
  onSaveCredential: (credentialRef: string, secret: string) => void;
  onUpdateRuntime: (next: Partial<LocalServerRuntimeConfig>) => void;
  onRefreshMetrics?: () => void;
  onPickGgufFile?: () => void;
  onChangeAutoApprove?: (next: AutoApproveConfig) => void;
  onExpandTab?: () => void;
  onClose?: () => void;
}

function barColor(percent: number | null | undefined, kind: 'cpu' | 'ram' | 'gpu'): string {
  if (percent === null || percent === undefined) return 'bg-[#222226]';
  if (percent >= 88) return 'bg-[#e5484d]';
  if (percent >= 72 || kind === 'gpu') return kind === 'cpu' && percent < 72 ? 'bg-[#4cc38a]' : 'bg-[#d99b26]';
  return 'bg-[#4cc38a]';
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked
          ? 'border-[#3b82f6] bg-[#3b82f6]'
          : 'border-[#ededed]/15 bg-[#222226]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#ededed] transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export const SettingsCenterPanel = React.memo(function SettingsCenterPanel({
  layout = 'wide',
  initialSection = 'local_server',
  models,
  localOnlyMode,
  credentialStatus,
  discoveredModels,
  testResult,
  systemMetrics,
  runtime,
  autoApprove,
  pickedGgufPath,
  onToggleLocalOnly,
  onRegisterModel,
  onDeleteModel,
  onDiscoverModels,
  onTestModel,
  onSaveCredential,
  onUpdateRuntime,
  onRefreshMetrics,
  onPickGgufFile,
  onChangeAutoApprove,
  onExpandTab,
  onClose,
}: SettingsCenterPanelProps): React.JSX.Element {
  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [revealKey, setRevealKey] = useState(false);
  const [copiedField, setCopiedField] = useState<'address' | 'key' | null>(null);

  const [provider, setProvider] = useState<ProviderKind>('lmstudio');
  const [name, setName] = useState('Local Coder');
  const [baseUrl, setBaseUrl] = useState(PROVIDER_META.lmstudio.defaultUrl);
  const [modelId, setModelId] = useState(PROVIDER_META.lmstudio.defaultModel);
  const [role, setRole] = useState<ModelRole>('chat');
  const [credentialRef, setCredentialRef] = useState('os:openai');
  const [secretInput, setSecretInput] = useState('');
  const [temperature, setTemperature] = useState('0.2');

  useEffect(() => {
    if (!pickedGgufPath) return;
    const baseName = pickedGgufPath.split(/[/\\]/).pop() ?? 'custom-gguf';
    setShowAddForm(true);
    setProvider('openai-compatible');
    setName(baseName.replace(/\.gguf$/i, ''));
    setModelId(baseName);
    setBaseUrl(
      `http://127.0.0.1:${runtime.port || PROVIDER_META.lmstudio.defaultPort}/v1`
    );
  }, [pickedGgufPath, runtime.port]);

  useEffect(() => {
    if (!onRefreshMetrics) return;
    onRefreshMetrics();
    const id = window.setInterval(onRefreshMetrics, 3000);
    return () => window.clearInterval(id);
  }, [onRefreshMetrics]);

  const isCompact = layout === 'compact';

  const activeLocalEndpoint = useMemo(() => {
    if (!runtime.enabled) return 'Unavailable';
    const host = runtime.serveOnLan ? '0.0.0.0' : '127.0.0.1';
    const port =
      runtime.port || PROVIDER_META[runtime.provider].defaultPort || '1234';
    return `http://${host}:${port}/v1`;
  }, [runtime.enabled, runtime.port, runtime.provider, runtime.serveOnLan]);

  const displayedModels = useMemo(() => {
    if (section === 'local_server') return models.filter((m) => m.isLocal);
    if (section === 'providers') return models;
    return models;
  }, [models, section]);

  const copyValue = (field: 'address' | 'key', text: string): void => {
    void navigator.clipboard?.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1200);
  };

  const handleProviderChange = (next: ProviderKind): void => {
    setProvider(next);
    const preset = PROVIDER_META[next];
    setBaseUrl(preset.defaultUrl);
    setModelId(preset.defaultModel);
    if (preset.ref) setCredentialRef(preset.ref);
  };

  const handleSaveModel = (): void => {
    const isLocal =
      PROVIDER_META[provider].isLocal &&
      (baseUrl.includes('127.0.0.1') ||
        baseUrl.includes('localhost') ||
        baseUrl.includes('0.0.0.0'));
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
    setShowAddForm(false);
  };

  const navItems: Array<{
    id: SettingsSectionId;
    label: string;
    group: 'General' | 'AI';
    Icon: React.ComponentType<{ size?: number; className?: string }>;
  }> = [
    { id: 'about', label: 'About', group: 'General', Icon: Info },
    { id: 'appearance', label: 'Appearance', group: 'General', Icon: Palette },
    { id: 'shortcuts', label: 'Shortcuts', group: 'General', Icon: Keyboard },
    { id: 'agent_behavior', label: 'Agent Behavior', group: 'AI', Icon: Bot },
    { id: 'providers', label: 'AI Providers', group: 'AI', Icon: SlidersHorizontal },
    { id: 'local_server', label: 'Local Model Server', group: 'AI', Icon: Server },
  ];

  const filteredNav = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q ? navItems.filter((item) => item.label.toLowerCase().includes(q)) : navItems;
  }, [searchQuery]);

  const cpuPct = systemMetrics?.cpuPercent ?? 0;
  const ramPct = systemMetrics?.ramPercent ?? 0;
  const gpuPct = systemMetrics?.gpuPercent ?? null;

  const renderHardwareTelemetry = (): React.JSX.Element => (
    <div
      className={`grid gap-2 ${
        isCompact ? 'grid-cols-1 min-[300px]:grid-cols-3' : 'grid-cols-1 sm:grid-cols-3'
      }`}
    >
      <div className="rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] p-3">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#ededed]">CPU</span>
          <span className="font-mono font-semibold tabular-nums text-[#ededed]">{cpuPct}%</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#222226]">
          <div
            className={`h-full transition-all duration-300 ${barColor(cpuPct, 'cpu')}`}
            style={{ width: `${Math.max(4, cpuPct)}%` }}
          />
        </div>
        <div className="mt-2 truncate text-[11px] text-[#85858b]">
          System usage {systemMetrics ? `· ${systemMetrics.cpuCores} cores` : ''}
        </div>
      </div>

      <div className="rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] p-3">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#ededed]">RAM</span>
          <span className="font-mono font-semibold tabular-nums text-[#ededed]">{ramPct}%</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#222226]">
          <div
            className={`h-full transition-all duration-300 ${barColor(ramPct, 'ram')}`}
            style={{ width: `${Math.max(4, ramPct)}%` }}
          />
        </div>
        <div className="mt-2 truncate font-mono text-[11px] tabular-nums text-[#85858b]">
          {systemMetrics
            ? `${systemMetrics.ramUsedGb} / ${systemMetrics.ramTotalGb} GB · ${systemMetrics.ramFreeGb} GB free`
            : 'Measuring memory...'}
        </div>
      </div>

      <div className="rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] p-3">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#ededed]">GPU</span>
          <span className="font-mono font-semibold tabular-nums text-[#ededed]">
            {gpuPct !== null ? `${gpuPct}%` : 'N/A'}
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#222226]">
          <div
            className={`h-full transition-all duration-300 ${barColor(gpuPct, 'gpu')}`}
            style={{ width: `${gpuPct !== null ? Math.max(4, gpuPct) : 0}%` }}
          />
        </div>
        <div className="mt-2 truncate font-mono text-[11px] tabular-nums text-[#85858b]">
          {systemMetrics?.gpuVramTotalGb !== null && systemMetrics?.gpuVramTotalGb !== undefined
            ? `${systemMetrics.gpuVramUsedGb} / ${systemMetrics.gpuVramTotalGb} GB · ${systemMetrics.gpuVramFreeMb} MB free`
            : 'No NVIDIA GPU stats'}
        </div>
      </div>
    </div>
  );

  const renderAddModelForm = (): React.JSX.Element => (
    <div className="space-y-2.5 rounded-[10px] border border-[#3b82f6]/30 bg-[#141416] p-3 text-[12px]">
      <div className="flex items-center justify-between">
        <span className="font-medium text-[#ededed]">Configure Local or Cloud Model</span>
        <div className="flex items-center gap-1.5">
          {onPickGgufFile && (
            <button
              type="button"
              onClick={onPickGgufFile}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] border border-[#ededed]/[0.08] bg-[#19191c] px-2 text-[11px] text-[#a1a1a6] hover:text-[#ededed]"
            >
              <FileUp size={12} />
              <span>Import GGUF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm(false)}
            aria-label="Cancel add model"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="Provider kind"
          value={provider}
          onChange={(e) => handleProviderChange(e.target.value as ProviderKind)}
          className="h-8 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2 text-[12px] text-[#ededed]"
        >
          <option value="lmstudio">LM Studio</option>
          <option value="ollama">Ollama</option>
          <option value="openai-compatible">OpenAI-Compatible / GGUF</option>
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
          {ROLES.map((r) => (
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
          className="h-8 min-w-0 flex-1 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 font-mono text-[12px] text-[#ededed]"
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

      {!PROVIDER_META[provider].isLocal && (
        <div className="flex gap-2 border-t border-[#ededed]/[0.06] pt-2">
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
            className="h-8 min-w-0 flex-1 rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 text-[12px] text-[#ededed]"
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
  );

  const renderModelsSection = (): React.JSX.Element => (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[12px] font-medium text-[#ededed]">Models</span>
          <span className="ml-2 text-[11px] text-[#85858b]">Model &amp; Credential Manager</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onPickGgufFile && (
            <button
              type="button"
              onClick={onPickGgufFile}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] border border-[#ededed]/[0.08] bg-[#141416] px-2.5 text-[11px] text-[#a1a1a6] transition-colors hover:text-[#ededed]"
            >
              <FileUp size={12} />
              <span>GGUF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] bg-[#93c5fd] px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#bfdbfe]"
          >
            <Plus size={12} />
            <span>Add model</span>
            <ChevronDown size={11} />
          </button>
        </div>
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

      {showAddForm && renderAddModelForm()}

      {displayedModels.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] px-4 py-6 text-center">
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#ededed]/[0.08] bg-[#19191c] text-[#a1a1a6]">
            <Cpu size={16} />
          </div>
          <div className="text-[13px] font-medium text-[#ededed]">No models added</div>
          <p className="mt-1 max-w-xs text-[11px] leading-4 text-[#85858b]">
            Add a model from LM Studio, Ollama, or import a GGUF file to get started.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#ededed]/[0.06] overflow-hidden rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416]">
          {displayedModels.map((m) => {
            const hasKey = !m.credentialRef || Boolean(credentialStatus[m.credentialRef]);
            return (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 truncate text-[12px] font-medium text-[#ededed]">
                    <span className="truncate">{m.name}</span>
                    <span className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#a1a1a6]">
                      {m.role}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-[#85858b]">
                    {m.provider} · {m.modelId} ·{' '}
                    {m.isLocal ? 'Local' : hasKey ? 'Key ready' : 'Key missing'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <StatefulButton className="h-7 px-2 text-[11px]" onClick={() => onTestModel(m)}>
                    Test
                  </StatefulButton>
                  <button
                    type="button"
                    onClick={() => onRegisterModel({ ...m, enabled: !m.enabled })}
                    className={`h-7 cursor-pointer rounded-[6px] px-2 font-mono text-[11px] transition-colors ${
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
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#85858b] hover:bg-[#222226] hover:text-[#e5484d]"
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderLocalServerView = (): React.JSX.Element => (
    <div className="space-y-4">
      {renderHardwareTelemetry()}

      {/* Connect Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#ededed]">Connect</span>
          <span className="font-mono text-[11px] text-[#85858b]">
            {runtime.provider} endpoint
          </span>
        </div>
        <div className="divide-y divide-[#ededed]/[0.06] overflow-hidden rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] text-[12px]">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <span className="text-[#ededed]">Server address</span>
            <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-[#a1a1a6]">
              <span className="truncate">{activeLocalEndpoint}</span>
              <button
                type="button"
                aria-label="Copy server address"
                onClick={() => copyValue('address', activeLocalEndpoint)}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
              >
                {copiedField === 'address' ? (
                  <Check size={12} className="text-[#4cc38a]" />
                ) : (
                  <Copy size={12} />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <span className="text-[#ededed]">API key</span>
            <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] text-[#a1a1a6]">
              <span className="truncate">
                {runtime.enabled
                  ? revealKey
                    ? 'local-no-auth-required'
                    : '••••••••••••'
                  : 'Unavailable'}
              </span>
              <button
                type="button"
                aria-label={revealKey ? 'Hide API key' : 'Show API key'}
                onClick={() => setRevealKey((v) => !v)}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
              >
                {revealKey ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
              <button
                type="button"
                aria-label="Copy local API key"
                onClick={() => copyValue('key', 'local-no-auth-required')}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
              >
                {copiedField === 'key' ? (
                  <Check size={12} className="text-[#4cc38a]" />
                ) : (
                  <Copy size={12} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Models List */}
      {renderModelsSection()}

      {/* Runtime Section */}
      <div className="space-y-2">
        <div className="text-[12px] font-medium text-[#ededed]">Runtime</div>
        <div className="divide-y divide-[#ededed]/[0.06] overflow-hidden rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] text-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-[#ededed]">Server port</div>
              <div className="text-[11px] text-[#85858b]">
                Leave blank to choose an available port automatically.
              </div>
            </div>
            <input
              type="text"
              value={runtime.port}
              placeholder="Automatic"
              aria-label="Server port"
              onChange={(e) => onUpdateRuntime({ port: e.target.value })}
              className="h-8 w-28 rounded-[7px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 font-mono text-[12px] tabular-nums text-[#ededed] placeholder:text-[#85858b] focus:border-[#3b82f6]/50 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-[#ededed]">Models kept loaded</div>
              <div className="text-[11px] text-[#85858b]">
                Keep one model loaded to reduce memory use, or retain every model you use.
              </div>
            </div>
            <select
              aria-label="Models kept loaded"
              value={runtime.modelsKeptLoaded}
              onChange={(e) =>
                onUpdateRuntime({
                  modelsKeptLoaded: e.target.value as LocalServerRuntimeConfig['modelsKeptLoaded'],
                })
              }
              className="h-8 rounded-[7px] border border-[#ededed]/[0.08] bg-[#111113] px-2.5 text-[12px] text-[#ededed]"
            >
              <option value="all">All models</option>
              <option value="single">Single model (16GB RAM)</option>
              <option value="auto_unload">Auto-unload idle</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-[#ededed]">Serve on local network</div>
              <div className="text-[11px] text-[#85858b]">
                Allow trusted devices on your Wi-Fi or LAN to connect.
              </div>
            </div>
            <ToggleSwitch
              checked={runtime.serveOnLan}
              onChange={(serveOnLan) => onUpdateRuntime({ serveOnLan })}
              label="Serve on local network"
            />
          </div>
        </div>
      </div>
    </div>
  );

  const renderSectionBody = (): React.JSX.Element => {
    switch (section) {
      case 'local_server':
        return renderLocalServerView();
      case 'providers':
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] px-3.5 py-2.5 text-[12px]">
              <div>
                <div className="font-medium text-[#ededed]">Local-only enforcement</div>
                <div className="text-[11px] text-[#85858b]">
                  Block all outbound cloud LLM requests even if keys exist in vault.
                </div>
              </div>
              <ToggleSwitch
                checked={localOnlyMode}
                onChange={onToggleLocalOnly}
                label="Local only mode"
              />
            </div>
            {renderModelsSection()}
          </div>
        );
      case 'agent_behavior':
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] px-3.5 py-2.5 text-[12px]">
              <div className="flex items-center gap-2">
                <Shield size={15} className="text-[#4cc38a]" />
                <div>
                  <div className="font-medium text-[#ededed]">Offline Local-Only Mode</div>
                  <div className="text-[11px] text-[#85858b]">
                    Restricts agent orchestration strictly to local endpoints.
                  </div>
                </div>
              </div>
              <ToggleSwitch
                checked={localOnlyMode}
                onChange={onToggleLocalOnly}
                label="Offline Local Only Mode"
              />
            </div>
            {autoApprove && onChangeAutoApprove && (
              <div className="overflow-hidden rounded-[10px] border border-[#ededed]/[0.07]">
                <AutoApproveBar value={autoApprove} onChange={onChangeAutoApprove} />
              </div>
            )}
          </div>
        );
      case 'shortcuts':
        return (
          <div className="divide-y divide-[#ededed]/[0.06] overflow-hidden rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] text-[12px]">
            {[
              ['Open BrexCode Sidebar', 'Ctrl+L / Cmd+L'],
              ['Toggle Agent Tab / IDE', 'Ctrl+Shift+L / Cmd+Shift+L'],
              ['Edit Selection with AI', 'Ctrl+I / Cmd+I'],
              ['Send Prompt / New Line', 'Enter / Shift+Enter'],
            ].map(([label, keys]) => (
              <div key={label} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[#ededed]">{label}</span>
                <kbd className="rounded bg-[#222226] px-2 py-0.5 font-mono text-[11px] text-[#a1a1a6]">
                  {keys}
                </kbd>
              </div>
            ))}
          </div>
        );
      case 'appearance':
      case 'about':
        return (
          <div className="space-y-3 rounded-[10px] border border-[#ededed]/[0.07] bg-[#141416] p-4 text-[12px]">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#ededed]/15 bg-[#19191c] text-[20px] font-semibold text-[#ededed]">
                乙
              </span>
              <div>
                <div className="text-[14px] font-semibold text-[#ededed]">BrexCode AI</div>
                <div className="text-[11px] text-[#85858b]">
                  Native Rust + GPUI workbench · Unslop Graphite Theme
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-5 text-[#a1a1a6]">
              Local-first AI development environment supporting LM Studio, Ollama, GGUF local endpoints,
              and OS keychain-backed OpenAI, Anthropic, and Gemini credentials.
            </p>
          </div>
        );
    }
  };

  if (isCompact) {
    return (
      <div className="max-h-[460px] space-y-3 overflow-y-auto border-b border-[#ededed]/[0.08] bg-[#161618] p-3 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                runtime.enabled ? 'bg-[#4cc38a]' : 'bg-[#85858b]'
              }`}
            />
            <span className="truncate text-[13px] font-semibold text-[#ededed]">
              Local Model Server
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {onExpandTab && (
              <button
                type="button"
                onClick={onExpandTab}
                title="Open Local Model Server in full IDE tab"
                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] border border-[#ededed]/[0.08] bg-[#19191c] px-1.5 text-[10px] text-[#a1a1a6] hover:border-[#3b82f6]/40 hover:text-[#ededed]"
              >
                <Maximize2 size={10} />
                <span>Tab</span>
              </button>
            )}
            <ToggleSwitch
              checked={runtime.enabled}
              onChange={(enabled) => onUpdateRuntime({ enabled })}
              label="Enable local server"
            />
          </div>
        </div>

        <div className="flex gap-1 rounded-[7px] border border-[#ededed]/[0.06] bg-[#111113] p-0.5 text-[11px]">
          {(
            [
              ['local_server', 'Local Server'],
              ['providers', 'Providers'],
              ['agent_behavior', 'Agent'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex-1 cursor-pointer rounded-[5px] px-1.5 py-1 font-medium transition-colors ${
                section === id
                  ? 'bg-[#222226] text-[#ededed]'
                  : 'text-[#85858b] hover:text-[#ededed]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {renderSectionBody()}
      </div>
    );
  }

  const activeTitle =
    navItems.find((n) => n.id === section)?.label ?? 'Local Model Server';

  return (
    <div className="flex min-h-[540px] w-full overflow-hidden rounded-[12px] border border-[#ededed]/[0.08] bg-[#18181b] text-[#ededed] shadow-2xl">
      {/* Left Navigation Rail (Matches Reference Settings Architecture) */}
      <aside className="flex w-[212px] shrink-0 flex-col border-r border-[#ededed]/[0.07] bg-[#141416] p-2.5">
        <div className="relative mb-3">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#85858b]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings"
            aria-label="Search settings"
            className="h-8 w-full rounded-[7px] border border-[#ededed]/[0.08] bg-[#111113] pl-8 pr-2 text-[12px] text-[#ededed] placeholder:text-[#85858b] focus:border-[#3b82f6]/50 focus:outline-none"
          />
        </div>

        <nav className="flex-1 space-y-3 overflow-y-auto">
          {(['General', 'AI'] as const).map((group) => {
            const items = filteredNav.filter((i) => i.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                {group === 'AI' && (
                  <div className="px-2 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wider text-[#85858b]">
                    AI
                  </div>
                )}
                {items.map(({ id, label, Icon }) => {
                  const active = section === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSection(id)}
                      className={`flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                        active
                          ? 'bg-[#222226] font-medium text-[#ededed]'
                          : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
                      }`}
                    >
                      <Icon size={14} className="shrink-0 text-[#85858b]" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Settings Content Canvas */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-tight text-[#ededed]">
            {activeTitle}
          </h2>
          <div className="flex items-center gap-2.5">
            {section === 'local_server' && (
              <>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#85858b]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      runtime.enabled ? 'bg-[#4cc38a]' : 'bg-[#85858b]'
                    }`}
                  />
                  <span>{runtime.enabled ? 'Active' : 'Idle'}</span>
                </span>
                <ToggleSwitch
                  checked={runtime.enabled}
                  onChange={(enabled) => onUpdateRuntime({ enabled })}
                  label="Toggle Local Model Server"
                />
              </>
            )}
            {onRefreshMetrics && section === 'local_server' && (
              <button
                type="button"
                onClick={onRefreshMetrics}
                title="Refresh system telemetry"
                aria-label="Refresh telemetry"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
              >
                <RefreshCw size={13} />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#85858b] hover:bg-[#222226] hover:text-[#ededed]"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {renderSectionBody()}
      </div>
    </div>
  );
});
