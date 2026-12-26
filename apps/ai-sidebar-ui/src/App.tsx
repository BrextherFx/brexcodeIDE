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
} from '@brexcode/ui-components';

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

const WELCOME_MESSAGE: UiMessage = {
  id: 'welcome',
  role: 'system',
  text: 'BrexCode AI ready. Choose Ask, Edit, or Agent mode and connect LM Studio, Ollama, or a cloud provider.',
};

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
  const [messages, setMessages] = useState<UiMessage[]>([WELCOME_MESSAGE]);
  const [patches, setPatches] = useState<ProposedPatch[]>([]);
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function refreshStandaloneModels(): void {
    void fetch(`${DEFAULT_ENGINE_URL}/models`)
      .then((r) => r.json())
      .then((data: { models?: ModelConfig[]; localOnlyMode?: boolean }) => {
        if (data.models) {
          setModels(data.models);
          if (!selectedModelId && data.models[0]?.id) setSelectedModelId(data.models[0].id);
          const refs = data.models.map((m) => m.credentialRef).filter(Boolean).join(',');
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
      .catch(() => setStatusText('AI Engine offline (start apps/ai-engine)'));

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
          if (list[0]?.id) setSelectedModelId(list[0].id);
          setLocalOnlyMode(Boolean(msg.localOnlyMode));
          if (msg.activeFile) setActiveFile(msg.activeFile as ActiveFileContext);
          if (msg.conversations) setConversations(msg.conversations as ConversationRecord[]);
          if (msg.credentialStatus) setCredentialStatus(msg.credentialStatus as Record<string, boolean>);
        } else if (msg.type === 'models_updated') {
          setModels((msg.models as ModelConfig[]) ?? []);
          setLocalOnlyMode(Boolean(msg.localOnlyMode));
          if (msg.credentialStatus) setCredentialStatus(msg.credentialStatus as Record<string, boolean>);
        } else if (msg.type === 'conversations_updated') {
          setConversations((msg.conversations as ConversationRecord[]) ?? []);
        } else if (msg.type === 'conversation_loaded') {
          setActiveConversationId(msg.conversationId as string | undefined);
          const loaded = (msg.messages as Array<{ id?: string; role: string; content: string }>) ?? [];
          setMessages(
            loaded.length > 0
              ? loaded.map((m, idx) => ({
                  id: m.id || `loaded-${idx}`,
                  role: (m.role as UiMessage['role']) || 'assistant',
                  text: m.content,
                }))
              : [WELCOME_MESSAGE]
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
    setStatusText('Running...');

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
      if (!overridePrompt && trimmed) setPrompt('');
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

  async function copyMessageText(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setStatusText('Copied response');
    } catch {
      // Clipboard blocked in restricted DOM context
    }
  }

  return (
    <div className="flex h-screen flex-col bg-[#0b0f17] text-slate-100">
      <header className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#080b12] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">BREX AI</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
            {localOnlyMode ? 'Local-only' : inWebview ? 'Code OSS' : 'Preview'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Conversations"
            onClick={() => {
              setShowHistory((v) => !v);
              setShowSettings(false);
            }}
            className={`rounded px-1.5 py-1 text-[11px] ${
              showHistory ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            History
          </button>
          <button
            type="button"
            title="Model & Credential Settings"
            onClick={() => {
              setShowSettings((v) => !v);
              setShowHistory(false);
            }}
            className={`rounded px-1.5 py-1 text-[11px] ${
              showSettings ? 'bg-slate-800 text-sky-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Models
          </button>
        </div>
      </header>

      <div className="space-y-1.5 border-b border-slate-800/80 bg-[#0d121c] px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <ModeSwitcher mode={mode} onChange={setMode} />
          <button
            type="button"
            onClick={toggleAttachPanel}
            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            @file ({attachedFiles.length})
          </button>
        </div>
        <ModelSelector
          models={models}
          selectedModelId={selectedModelId}
          localOnlyMode={localOnlyMode}
          onSelect={setSelectedModelId}
        />
        {(activeFile || attachedFiles.length > 0) && (
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            {activeFile && (
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-sky-300">
                Active: {activeFile.relativePath}
              </span>
            )}
            {attachedFiles.map((file) => (
              <button
                key={file}
                type="button"
                onClick={() => setAttachedFiles((prev) => prev.filter((f) => f !== file))}
                className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300 hover:bg-slate-700"
                title="Remove file context"
              >
                @{file} x
              </button>
            ))}
          </div>
        )}
      </div>

      {showFilePicker && (
        <div className="max-h-36 overflow-y-auto border-b border-slate-800 bg-[#090d14] p-2 text-[11px]">
          <div className="mb-1 flex items-center justify-between text-slate-400">
            <span>Attach workspace file</span>
            <button type="button" onClick={() => setShowFilePicker(false)} className="hover:text-white">
              Done
            </button>
          </div>
          {workspaceFiles.slice(0, 60).map((f) => {
            const added = attachedFiles.includes(f);
            return (
              <button
                key={f}
                type="button"
                onClick={() =>
                  setAttachedFiles((prev) => (added ? prev.filter((x) => x !== f) : [...prev, f]))
                }
                className={`block w-full truncate rounded px-2 py-0.5 text-left font-mono ${
                  added ? 'bg-sky-500/20 text-sky-300' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {added ? '✓ ' : '+ '}
                {f}
              </button>
            );
          })}
        </div>
      )}

      {showHistory && (
        <ConversationDrawer
          conversations={conversations}
          activeConversationId={activeConversationId}
          onCreate={() => {
            setActiveConversationId(undefined);
            setMessages([WELCOME_MESSAGE]);
            setPatches([]);
            setShowHistory(false);
          }}
          onSelect={(id) => {
            if (vscodeRef.current) {
              vscodeRef.current.postMessage({ type: 'load_conversation', conversationId: id });
            } else {
              void fetch(`${DEFAULT_ENGINE_URL}/conversations/messages?conversationId=${encodeURIComponent(id)}`)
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
              void fetch(`${DEFAULT_ENGINE_URL}/conversations?conversationId=${encodeURIComponent(id)}`, {
                method: 'DELETE',
              }).then(() => refreshStandaloneModels());
            }
            if (activeConversationId === id) {
              setActiveConversationId(undefined);
              setMessages([WELCOME_MESSAGE]);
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
              vscodeRef.current.postMessage({ type: 'discover_models', provider, baseUrl, credentialRef });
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
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-6 whitespace-pre-wrap bg-blue-600/20 text-slate-100 ring-1 ring-blue-500/30'
                : m.role === 'assistant'
                  ? 'mr-2 border border-slate-800 bg-slate-900/90 text-slate-200'
                  : 'border border-slate-800/60 bg-slate-950/60 text-slate-400'
            }`}
          >
            {m.role === 'assistant' ? (
              <>
                <MarkdownMessage content={m.text} />
                <div className="mt-2 flex items-center gap-2 border-t border-slate-800/70 pt-1 text-[10px] text-slate-500">
                  <button type="button" onClick={() => void copyMessageText(m.text)} className="hover:text-slate-300">
                    Copy
                  </button>
                  {lastUserPrompt && !isRunning && (
                    <button
                      type="button"
                      onClick={() => void submitPrompt(undefined, lastUserPrompt)}
                      className="hover:text-slate-300"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </>
            ) : (
              m.text
            )}
          </div>
        ))}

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
              setStatusText('Tool action denied');
            }}
          />
        )}
      </main>

      <footer className="border-t border-slate-800 bg-[#080b12] p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>{statusText}</span>
          {vscodeRef.current && (
            <button
              type="button"
              onClick={() => vscodeRef.current?.postMessage({ type: 'index_workspace' })}
              className="text-sky-400 hover:underline"
            >
              Re-index Workspace
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submitPrompt();
              }
            }}
            placeholder={`Ask BrexCode (${mode} mode)...`}
            className="flex-1 resize-none rounded-md border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          {isRunning ? (
            <button
              type="button"
              onClick={handleStop}
              className="rounded-md bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submitPrompt()}
              className="rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500"
            >
              Send
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}