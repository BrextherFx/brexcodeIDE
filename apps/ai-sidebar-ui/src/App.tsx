import React, { useEffect, useRef, useState } from 'react';
import type {
  ActiveFileContext,
  AgentEvent,
  ConversationRecord,
  DiscoveredModel,
  InteractionMode,
  ModelConfig,
  ModelTestResult,
  ProposedPatch,
  ProviderKind,
  ToolCallRequest,
} from '@brexcode/shared-types';
import {
  ApprovalPrompt,
  ConversationDrawer,
  MarkdownMessage,
  ModelSelector,
  ModelSettingsPanel,
  ModeSwitcher,
  PatchCard,
  PlaceholdersAndVanishPrompt,
  StatefulButton,
} from '@brexcode/ui-components';
import {
  Check,
  Copy,
  FileCode2,
  History,
  Paperclip,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';

interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
  }
}

interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
}

interface PendingApproval {
  requestId: string;
  summary: string;
  toolCall?: ToolCallRequest;
}

const DEFAULT_ENGINE_URL =
  (typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('engineUrl')) ||
  'http://127.0.0.1:4389';

const COMPOSER_HINTS = [
  'Trace authentication flow across the codebase',
  'Explain diagnostics in the active editor file',
  'Implement changes and verify with tests',
  'Inspect git diff for subtle edge cases',
];

export function App(): React.JSX.Element {
  const vscodeRef = useRef<VsCodeApi | null>(null);
  if (!vscodeRef.current && typeof window.acquireVsCodeApi === 'function') {
    vscodeRef.current = window.acquireVsCodeApi();
  }
  const inWebview = Boolean(vscodeRef.current);

  const [mode, setMode] = useState<InteractionMode>('ask');
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('lmstudio-chat');
  const [localOnlyMode, setLocalOnlyMode] = useState<boolean>(false);
  const [engineConnected, setEngineConnected] = useState<boolean>(false);
  const [activeFile, setActiveFile] = useState<ActiveFileContext | undefined>();
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [showFilePicker, setShowFilePicker] = useState<boolean>(false);

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>();
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  const [credentialStatus, setCredentialStatus] = useState<Record<string, boolean>>({});
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [testResult, setTestResult] = useState<ModelTestResult | null>(null);

  const [prompt, setPrompt] = useState<string>('');
  const [lastUserPrompt, setLastUserPrompt] = useState<string>('');
  const [statusText, setStatusText] = useState<string>('Ready');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [patches, setPatches] = useState<ProposedPatch[]>([]);
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function refreshStandaloneModels(): void {
    void fetch(`${DEFAULT_ENGINE_URL}/models`)
      .then((r) => r.json())
      .then((data: { models?: ModelConfig[]; localOnlyMode?: boolean }) => {
        setEngineConnected(true);
        if (data.models) {
          setModels(data.models);
          if (!selectedModelId && data.models[0]?.id) setSelectedModelId(data.models[0].id);
          const refs = data.models
            .map((m) => m.credentialRef)
            .filter(Boolean)
            .join(',');
          if (refs) {
            void fetch(`${DEFAULT_ENGINE_URL}/credentials/status?refs=${encodeURIComponent(refs)}`)
              .then((r) => r.json())
              .then((s: { status?: Record<string, boolean> }) => {
                if (s.status) setCredentialStatus(s.status);
              })
              .catch(() => {});
          }
        }
        setLocalOnlyMode(Boolean(data.localOnlyMode));
      })
      .catch(() => {
        setEngineConnected(false);
        setStatusText('Engine offline');
      });

    void fetch(`${DEFAULT_ENGINE_URL}/conversations?workspaceRoot=.`)
      .then((r) => r.json())
      .then((data: { conversations?: ConversationRecord[] }) => {
        if (data.conversations) setConversations(data.conversations);
      })
      .catch(() => {});
  }

  useEffect(() => {
    if (vscodeRef.current) {
      vscodeRef.current.postMessage({ type: 'ready' });
      const handler = (ev: MessageEvent) => {
        const msg = ev.data as { type: string; [key: string]: unknown };
        if (msg.type === 'init') {
          const list = (msg.models as ModelConfig[]) ?? [];
          setModels(list);
          setEngineConnected(list.length > 0);
          if (list[0]?.id) setSelectedModelId(list[0].id);
          setLocalOnlyMode(Boolean(msg.localOnlyMode));
          if (msg.activeFile) setActiveFile(msg.activeFile as ActiveFileContext);
          if (msg.conversations) setConversations(msg.conversations as ConversationRecord[]);
          if (msg.credentialStatus) setCredentialStatus(msg.credentialStatus as Record<string, boolean>);
        } else if (msg.type === 'models_updated') {
          setModels((msg.models as ModelConfig[]) ?? []);
          setEngineConnected(true);
          setLocalOnlyMode(Boolean(msg.localOnlyMode));
          if (msg.credentialStatus) setCredentialStatus(msg.credentialStatus as Record<string, boolean>);
        } else if (msg.type === 'conversations_updated') {
          setConversations((msg.conversations as ConversationRecord[]) ?? []);
        } else if (msg.type === 'conversation_loaded') {
          setActiveConversationId(msg.conversationId as string | undefined);
          const loaded = (msg.messages as Array<{ id?: string; role: string; content: string }>) ?? [];
          setMessages(
            loaded.map((m, idx) => ({
              id: m.id || `loaded-${idx}`,
              role: (m.role as UiMessage['role']) || 'assistant',
              text: m.content,
            }))
          );
          setPatches([]);
        } else if (msg.type === 'workspace_files') {
          setWorkspaceFiles((msg.files as string[]) ?? []);
        } else if (msg.type === 'models_discovered') {
          setDiscoveredModels((msg.models as DiscoveredModel[]) ?? []);
        } else if (msg.type === 'model_test_result') {
          setTestResult(msg.result as ModelTestResult);
        } else if (msg.type === 'active_file') {
          setActiveFile(msg.activeFile as ActiveFileContext | undefined);
        } else if (msg.type === 'prefill_prompt') {
          if (msg.mode) setMode(msg.mode as InteractionMode);
          if (typeof msg.prompt === 'string') setPrompt(msg.prompt);
        } else if (msg.type === 'agent_event') {
          if (typeof msg.conversationId === 'string') setActiveConversationId(msg.conversationId);
          handleAgentEvent(msg.event as AgentEvent);
        } else if (msg.type === 'patch_updated') {
          const updated = msg.patch as ProposedPatch;
          setPatches((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }
      };
      window.addEventListener('message', handler);
      return () => window.removeEventListener('message', handler);
    }

    refreshStandaloneModels();
    return undefined;
  }, []);

  function handleAgentEvent(event: AgentEvent): void {
    if (event.type === 'status') {
      setStatusText(event.detail || event.status);
    } else if (event.type === 'text_delta') {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant') {
          return [...prev.slice(0, -1), { ...last, text: last.text + event.delta }];
        }
        return [...prev, { id: `asst-${Date.now()}`, role: 'assistant', text: event.delta }];
      });
    } else if (event.type === 'patch_proposed') {
      setPatches((prev) => [...prev, event.patch]);
    } else if (event.type === 'approval_required') {
      setApproval({ requestId: event.requestId, summary: event.summary, toolCall: event.toolCall });
      setIsRunning(false);
    } else if (event.type === 'completed') {
      setStatusText('Completed');
      setIsRunning(false);
    } else if (event.type === 'error') {
      setMessages((prev) => [...prev, { id: `err-${Date.now()}`, role: 'system', text: `Error: ${event.message}` }]);
      setStatusText('Error');
      setIsRunning(false);
    }
  }

  async function submitPrompt(approvedToolCallIds?: string[], overridePrompt?: string): Promise<void> {
    const trimmed = (overridePrompt ?? prompt).trim();
    if (!trimmed && (!approvedToolCallIds || approvedToolCallIds.length === 0)) return;

    if (trimmed) {
      setLastUserPrompt(trimmed);
      setMessages((prev) => [...prev, { id: `usr-${Date.now()}`, role: 'user', text: trimmed }]);
    }
    setIsRunning(true);
    setApproval(null);
    setStatusText('Running');

    if (vscodeRef.current) {
      vscodeRef.current.postMessage({
        type: 'run_agent',
        mode,
        prompt: trimmed,
        modelConfigId: selectedModelId,
        conversationId: activeConversationId,
        attachedFiles,
        approvedToolCallIds,
      });
      if (!overridePrompt && trimmed) setPrompt('');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`${DEFAULT_ENGINE_URL}/agent/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          workspaceRoot: '.',
          mode,
          prompt: trimmed || 'Continue with approved tool execution.',
          modelConfigId: selectedModelId,
          conversationId: activeConversationId,
          activeFile,
          approvedToolCallIds,
        }),
        signal: controller.signal,
      });
      if (!res.body) throw new Error('No response body');
      if (!overridePrompt && trimmed) setPrompt('');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const parsed = JSON.parse(line) as { event: AgentEvent; conversationId?: string };
          if (parsed.conversationId) setActiveConversationId(parsed.conversationId);
          handleAgentEvent(parsed.event);
        }
      }
      refreshStandaloneModels();
    } catch (err) {
      handleAgentEvent({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsRunning(false);
    }
  }

  function handleStop(): void {
    if (vscodeRef.current) {
      vscodeRef.current.postMessage({ type: 'cancel_agent' });
    } else {
      abortRef.current?.abort();
    }
    setIsRunning(false);
    setStatusText('Cancelled');
  }

  function toggleAttachPanel(): void {
    const next = !showFilePicker;
    setShowFilePicker(next);
    if (next && workspaceFiles.length === 0) {
      if (vscodeRef.current) {
        vscodeRef.current.postMessage({ type: 'list_workspace_files' });
      } else {
        void fetch(`${DEFAULT_ENGINE_URL}/workspaces/files?workspaceRoot=.`)
          .then((r) => r.json())
          .then((d: { files?: string[] }) => setWorkspaceFiles(d.files ?? []))
          .catch(() => {});
      }
    }
  }

  async function copyMessageText(id: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setStatusText('Copied');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked in restricted DOM context
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-x-hidden bg-[#111113] text-[#ededed]">
      <header className="flex h-11 shrink-0 items-center justify-between gap-1 border-b border-[#ededed]/[0.08] bg-[#161618] px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-4 w-4 shrink-0 text-[#ededed]"
          >
            <rect x="4" y="4" width="2.7" height="16" rx="0.8" fill="currentColor" />
            <path
              d="M9.2 5.4H17.8L10.2 11.4C9.5 12 9.2 12.9 9.2 14.3C9.2 17.2 10.6 18.6 14.0 18.6H18.2C19.4 18.6 20.0 17.8 20.3 15.8"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="16.8" y="10.8" width="2.8" height="2.8" rx="0.8" fill="#3b82f6" />
          </svg>
          <span className="shrink-0 whitespace-nowrap text-[13px] font-medium tracking-tight text-[#ededed]">BrexCode</span>
          <span
            title={engineConnected ? 'AI Engine online' : 'AI Engine offline'}
            className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
              engineConnected ? 'bg-[#4cc38a]' : 'bg-[#85858b]'
            }`}
          />
          {localOnlyMode && (
            <span className="shrink-0 rounded-[4px] border border-[#ededed]/[0.08] bg-[#19191c] px-1.5 py-0.5 font-mono text-[10px] text-[#85858b]">
              Local
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Conversations"
            onClick={() => {
              setShowHistory((v) => !v);
              setShowSettings(false);
            }}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] px-1.5 text-[11px] transition-colors duration-150 ${
              showHistory
                ? 'bg-[#222226] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
            }`}
          >
            <History size={13} strokeWidth={1.5} className="text-[#85858b]" />
            <span>History</span>
          </button>
          <button
            type="button"
            title="Model & Credential Settings"
            onClick={() => {
              setShowSettings((v) => !v);
              setShowHistory(false);
            }}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] px-1.5 text-[11px] transition-colors duration-150 ${
              showSettings
                ? 'bg-[#222226] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
            }`}
          >
            <SlidersHorizontal size={13} strokeWidth={1.5} className="text-[#85858b]" />
            <span>Models</span>
          </button>
        </div>
      </header>

      <div className="space-y-2.5 border-b border-[#ededed]/[0.08] bg-[#161618] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <ModeSwitcher mode={mode} onChange={setMode} />
          <button
            type="button"
            onClick={toggleAttachPanel}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-[#ededed]/[0.08] bg-[#19191c] px-2 text-[12px] text-[#a1a1a6] tabular-nums transition-colors duration-150 hover:bg-[#222226] hover:text-[#ededed]"
          >
            <Paperclip size={14} strokeWidth={1.5} className="text-[#85858b]" />
            <span>{attachedFiles.length > 0 ? `Attach (${attachedFiles.length})` : 'Attach'}</span>
          </button>
        </div>

        <ModelSelector
          models={models}
          selectedModelId={selectedModelId}
          localOnlyMode={localOnlyMode}
          onSelect={setSelectedModelId}
        />

        {(activeFile || attachedFiles.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            {activeFile && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-[6px] border border-[#ededed]/[0.08] bg-[#19191c] px-2 font-mono text-[12px] text-[#a1a1a6]">
                <FileCode2 size={13} strokeWidth={1.5} className="text-[#3b82f6]" />
                <span className="max-w-[220px] truncate text-[#ededed]">
                  {activeFile.relativePath}
                </span>
              </span>
            )}
            {attachedFiles.map((file) => (
              <button
                key={file}
                type="button"
                onClick={() => setAttachedFiles((prev) => prev.filter((f) => f !== file))}
                className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[#ededed]/[0.08] bg-[#222226] px-2 font-mono text-[12px] text-[#ededed] transition-colors duration-150 hover:border-[#ededed]/20"
                title="Remove file context"
              >
                <span>{file}</span>
                <X size={12} strokeWidth={1.5} className="text-[#85858b]" />
              </button>
            ))}
          </div>
        )}
      </div>

      {showFilePicker && (
        <div className="max-h-40 overflow-y-auto border-b border-[#ededed]/[0.08] bg-[#161618] p-3 text-[12px]">
          <div className="mb-2 flex items-center justify-between text-[#a1a1a6]">
            <span>Attach workspace files</span>
            <button
              type="button"
              onClick={() => setShowFilePicker(false)}
              className="rounded-[6px] px-2 py-0.5 text-[#ededed] hover:bg-[#222226]"
            >
              Done
            </button>
          </div>
          <div className="space-y-0.5">
            {workspaceFiles.slice(0, 60).map((f) => {
              const added = attachedFiles.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() =>
                    setAttachedFiles((prev) => (added ? prev.filter((x) => x !== f) : [...prev, f]))
                  }
                  className={`flex h-8 w-full items-center gap-2 truncate rounded-[6px] px-2 text-left font-mono transition-colors duration-150 ${
                    added ? 'bg-[#222226] text-[#ededed]' : 'text-[#a1a1a6] hover:bg-[#19191c]'
                  }`}
                >
                  <span className="w-4 shrink-0 text-[#3b82f6]">
                    {added ? <Check size={14} strokeWidth={1.75} /> : null}
                  </span>
                  <span className="truncate">{f}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showHistory && (
        <ConversationDrawer
          conversations={conversations}
          activeConversationId={activeConversationId}
          onCreate={() => {
            setActiveConversationId(undefined);
            setMessages([]);
            setPatches([]);
            setShowHistory(false);
          }}
          onSelect={(id) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'load_conversation', conversationId: id });
            } else {
              void fetch(
                `${DEFAULT_ENGINE_URL}/conversations/messages?conversationId=${encodeURIComponent(id)}`
              )
                .then((r) => r.json())
                .then((data: { messages?: Array<{ id?: string; role: string; content: string }> }) => {
                  setActiveConversationId(id);
                  const loaded = data.messages ?? [];
                  setMessages(
                    loaded.map((m, idx) => ({
                      id: m.id || `loaded-${idx}`,
                      role: (m.role as UiMessage['role']) || 'assistant',
                      text: m.content,
                    }))
                  );
                });
            }
            setShowHistory(false);
          }}
          onDelete={(id) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'delete_conversation', conversationId: id });
            } else {
              void fetch(
                `${DEFAULT_ENGINE_URL}/conversations?conversationId=${encodeURIComponent(id)}`,
                { method: 'DELETE' }
              ).then(() => refreshStandaloneModels());
            }
            if (activeConversationId === id) {
              setActiveConversationId(undefined);
              setMessages([]);
            }
          }}
        />
      )}

      {showSettings && (
        <ModelSettingsPanel
          models={models}
          localOnlyMode={localOnlyMode}
          credentialStatus={credentialStatus}
          discoveredModels={discoveredModels}
          testResult={testResult}
          onToggleLocalOnly={(enabled) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'set_local_only', enabled });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/settings/local-only`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ enabled }),
              }).then(() => refreshStandaloneModels());
            }
          }}
          onRegisterModel={(cfg) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'register_model', model: cfg });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/models/register`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(cfg),
              }).then(() => refreshStandaloneModels());
            }
          }}
          onDeleteModel={(id) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'delete_model', id });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/models?id=${encodeURIComponent(id)}`, {
                method: 'DELETE',
              }).then(() => refreshStandaloneModels());
            }
          }}
          onDiscoverModels={(provider: ProviderKind, baseUrl?: string, credentialRef?: string) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({
                type: 'discover_models',
                provider,
                baseUrl,
                credentialRef,
              });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/models/discover`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ provider, baseUrl, credentialRef }),
              })
                .then((r) => r.json())
                .then((d: { models?: DiscoveredModel[] }) => setDiscoveredModels(d.models ?? []))
                .catch(() => setDiscoveredModels([]));
            }
          }}
          onTestModel={(cfg) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'test_model', model: cfg });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/models/test`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(cfg),
              })
                .then((r) => r.json())
                .then((res: ModelTestResult) => setTestResult(res))
                .catch(() => {});
            }
          }}
          onSaveCredential={(credentialRef, secret) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'save_credential', credentialRef, secret });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/credentials`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ credentialRef, secret }),
              }).then(() => refreshStandaloneModels());
            }
          }}
        />
      )}

      <main className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <div className="rounded-[12px] border border-[#ededed]/[0.08] bg-[#19191c] p-3.5">
            <div className="text-[14px] font-medium text-[#ededed]">
              Repository workspace ready
            </div>
            <p className="mt-1 text-[13px] leading-5 text-[#a1a1a6]">
              Inspect symbols across files, generate reviewable diffs, or run verified tasks with local and cloud models.
            </p>
            <div className="mt-3 space-y-1.5 text-[12px] text-[#a1a1a6]">
              <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ededed]/[0.06] bg-[#111113] px-2.5 py-2">
                <span>Toggle AI sidebar</span>
                <kbd className="shrink-0 rounded-[4px] border border-[#ededed]/10 bg-[#222226] px-1.5 py-0.5 font-mono text-[11px] text-[#ededed]">
                  Ctrl+L
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ededed]/[0.06] bg-[#111113] px-2.5 py-2">
                <span>Edit selection</span>
                <kbd className="shrink-0 rounded-[4px] border border-[#ededed]/10 bg-[#222226] px-1.5 py-0.5 font-mono text-[11px] text-[#ededed]">
                  Ctrl+I
                </kbd>
              </div>
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-[12px] p-3 text-[13px] leading-5 ${
                m.role === 'user'
                  ? 'ml-6 whitespace-pre-wrap border border-[#ededed]/10 bg-[#222226] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : m.role === 'assistant'
                    ? 'mr-2 border border-[#ededed]/[0.08] bg-[#19191c] text-[#ededed]'
                    : 'border border-[#ededed]/[0.06] bg-[#161618] text-[#a1a1a6]'
              }`}
            >
              {m.role === 'assistant' ? (
                <>
                  <MarkdownMessage content={m.text} />
                  <div className="mt-2.5 flex items-center gap-3 border-t border-[#ededed]/[0.06] pt-2 text-[12px] text-[#85858b]">
                    <button
                      type="button"
                      onClick={() => void copyMessageText(m.id, m.text)}
                      className="inline-flex items-center gap-1 transition-colors duration-150 hover:text-[#ededed]"
                    >
                      {copiedId === m.id ? (
                        <Check size={13} strokeWidth={1.5} />
                      ) : (
                        <Copy size={13} strokeWidth={1.5} />
                      )}
                      <span>Copy</span>
                    </button>
                    {lastUserPrompt && !isRunning && (
                      <button
                        type="button"
                        onClick={() => void submitPrompt(undefined, lastUserPrompt)}
                        className="inline-flex items-center gap-1 transition-colors duration-150 hover:text-[#ededed]"
                      >
                        <RotateCcw size={13} strokeWidth={1.5} />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                </>
              ) : (
                m.text
              )}
            </div>
          ))
        )}

        {patches.map((patch) => (
          <PatchCard
            key={patch.id}
            patch={patch}
            onApply={(p) => vscodeRef.current?.postMessage({ type: 'apply_patch', patch: p })}
            onRollback={(p) => vscodeRef.current?.postMessage({ type: 'rollback_patch', patch: p })}
            onInspectDiff={(p) => vscodeRef.current?.postMessage({ type: 'inspect_diff', patch: p })}
          />
        ))}

        {approval && (
          <ApprovalPrompt
            requestId={approval.requestId}
            summary={approval.summary}
            toolCall={approval.toolCall}
            onApprove={(id) => void submitPrompt([id])}
            onDeny={() => {
              setApproval(null);
              setStatusText('Denied');
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#ededed]/[0.08] bg-[#161618] p-3">
        <div className="mb-2 flex items-center justify-between text-[12px] text-[#85858b]">
          <span className="truncate font-mono">{statusText}</span>
          {vscodeRef.current && (
            <StatefulButton
              className="h-7 px-2 text-[11px]"
              onClick={() => {
                vscodeRef.current?.postMessage({ type: 'index_workspace' });
              }}
            >
              <RefreshCw size={12} strokeWidth={1.5} className="text-[#85858b]" />
              <span>Re-index</span>
            </StatefulButton>
          )}
        </div>

        <PlaceholdersAndVanishPrompt
          placeholders={COMPOSER_HINTS}
          value={prompt}
          onChange={setPrompt}
          onSubmit={() => void submitPrompt()}
          onStop={handleStop}
          isRunning={isRunning}
        />
      </footer>
    </div>
  );
}
