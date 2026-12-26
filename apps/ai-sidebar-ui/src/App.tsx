import React, { useEffect, useRef, useState } from 'react';
import type {
  ActiveFileContext,
  AgentEvent,
  InteractionMode,
  ModelConfig,
  ProposedPatch,
  ToolCallRequest,
} from '@brexcode/shared-types';
import {
  ApprovalPrompt,
  ModelSelector,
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

const DEFAULT_ENGINE_URL = 'http://127.0.0.1:4389';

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
  const [prompt, setPrompt] = useState<string>('');
  const [statusText, setStatusText] = useState<string>('Ready');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'system',
      text: 'BrexCode AI ready. Choose Ask, Edit, or Agent mode and connect LM Studio, Ollama, or a cloud provider.',
    },
  ]);
  const [patches, setPatches] = useState<ProposedPatch[]>([]);
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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
        } else if (msg.type === 'active_file') {
          setActiveFile(msg.activeFile as ActiveFileContext | undefined);
        } else if (msg.type === 'prefill_prompt') {
          if (msg.mode) setMode(msg.mode as InteractionMode);
          if (typeof msg.prompt === 'string') setPrompt(msg.prompt);
        } else if (msg.type === 'agent_event') {
          handleAgentEvent(msg.event as AgentEvent);
        } else if (msg.type === 'patch_updated') {
          const updated = msg.patch as ProposedPatch;
          setPatches((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }
      };
      window.addEventListener('message', handler);
      return () => window.removeEventListener('message', handler);
    }

    // Standalone browser preview mode
    void fetch(`${DEFAULT_ENGINE_URL}/models`)
      .then((r) => r.json())
      .then((data: { models?: ModelConfig[]; localOnlyMode?: boolean }) => {
        if (data.models) {
          setModels(data.models);
          if (data.models[0]?.id) setSelectedModelId(data.models[0].id);
        }
        setLocalOnlyMode(Boolean(data.localOnlyMode));
      })
      .catch(() => {
        setStatusText('AI Engine offline (start apps/ai-engine)');
      });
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

  async function submitPrompt(approvedToolCallIds?: string[]): Promise<void> {
    const trimmed = prompt.trim();
    if (!trimmed && (!approvedToolCallIds || approvedToolCallIds.length === 0)) return;

    if (trimmed) {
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
        approvedToolCallIds,
      });
      if (trimmed) setPrompt('');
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
          const parsed = JSON.parse(line) as { event: AgentEvent };
          handleAgentEvent(parsed.event);
        }
      }
      if (trimmed) setPrompt('');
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

  return (
    <div className="flex h-screen flex-col bg-[#0b0f17] text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 bg-[#080b12] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-100">BREX AI</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
            {localOnlyMode ? 'Local-only' : inWebview ? 'Code OSS' : 'Preview'}
          </span>
        </div>
        <ModeSwitcher mode={mode} onChange={setMode} />
      </header>

      <div className="border-b border-slate-800/80 bg-[#0d121c] px-3 py-2">
        <ModelSelector
          models={models}
          selectedModelId={selectedModelId}
          localOnlyMode={localOnlyMode}
          onSelect={setSelectedModelId}
        />
        {activeFile && (
          <div className="mt-1.5 truncate text-[11px] text-slate-400">
            Context: <span className="font-mono text-sky-300">{activeFile.relativePath}</span>
          </div>
        )}
      </div>

      <main className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
              m.role === 'user'
                ? 'ml-6 bg-blue-600/20 text-slate-100 ring-1 ring-blue-500/30'
                : m.role === 'assistant'
                  ? 'mr-3 border border-slate-800 bg-slate-900/90 text-slate-200'
                  : 'border border-slate-800/60 bg-slate-950/60 text-slate-400'
            }`}
          >
            {m.text}
          </div>
        ))}

        {patches.map((patch) => (
          <PatchCard
            key={patch.id}
            patch={patch}
            onApply={(p) => vscodeRef.current?.postMessage({ type: 'apply_patch', patch: p })}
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
