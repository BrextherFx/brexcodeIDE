import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { detectLanguage, MonacoCodeEditor } from './MonacoCodeEditor.js';
import type { BrexCodeDesktopApi } from '../preload/index.js';

declare global {
  interface Window {
    brexcodeDesktop?: BrexCodeDesktopApi;
  }
}

interface OpenTab {
  relativePath: string;
  content: string;
  dirty: boolean;
}

interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
}

export function DesktopApp(): React.JSX.Element {
  const desktop = window.brexcodeDesktop;
  const [engineUrl, setEngineUrl] = useState('http://127.0.0.1:4389');
  const [engineToken, setEngineToken] = useState('');
  const [workspaceRoot, setWorkspaceRoot] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [selection, setSelection] = useState<ActiveFileContext['selection']>();

  const [models, setModels] = useState<ModelConfig[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('lmstudio-chat');
  const [localOnlyMode, setLocalOnlyMode] = useState(false);
  const [mode, setMode] = useState<InteractionMode>('ask');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'system',
      text: 'BrexCode AI Desktop ready. Open a folder, select files in Explorer, and run Ask, Edit, or Agent mode.',
    },
  ]);
  const [patches, setPatches] = useState<ProposedPatch[]>([]);
  const [approval, setApproval] = useState<{ requestId: string; summary: string; toolCall?: ToolCallRequest } | null>(null);
  const [aiStatus, setAiStatus] = useState('Ready');
  const [isRunning, setIsRunning] = useState(false);

  const [terminalCmd, setTerminalCmd] = useState('git status --short');
  const [terminalLog, setTerminalLog] = useState('$ BrexCode terminal ready.\n');
  const [termPendingCmd, setTermPendingCmd] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    async function boot() {
      const url = desktop ? await desktop.getEngineUrl() : 'http://127.0.0.1:4389';
      const token = desktop ? await desktop.getEngineToken() : '';
      setEngineUrl(url);
      setEngineToken(token);
      if (desktop) {
        const initialRoot = await desktop.getInitialWorkspace();
        setWorkspaceRoot(initialRoot);
        const list = await desktop.listFiles(initialRoot);
        setFiles(list);
        const first = list.find((f) => f === 'README.md') ?? list[0];
        if (first) {
          const text = await desktop.readFile(initialRoot, first);
          setTabs([{ relativePath: first, content: text, dirty: false }]);
          setActivePath(first);
        }
      }
      const res = await fetch(`${url}/models`, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
      }).catch(() => null);
      if (res?.ok) {
        const data = (await res.json()) as { models?: ModelConfig[]; localOnlyMode?: boolean };
        if (data.models) {
          setModels(data.models);
          if (data.models[0]?.id) setSelectedModelId(data.models[0].id);
        }
        setLocalOnlyMode(Boolean(data.localOnlyMode));
      }
    }
    void boot();
  }, [desktop]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.relativePath === activePath) ?? null,
    [tabs, activePath]
  );

  const visibleFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return q ? files.filter((f) => f.toLowerCase().includes(q)) : files;
  }, [files, fileFilter]);

  async function openFolder(): Promise<void> {
    if (!desktop) return;
    const picked = await desktop.openFolderDialog();
    if (!picked) return;
    setWorkspaceRoot(picked);
    const list = await desktop.listFiles(picked);
    setFiles(list);
    setTabs([]);
    setActivePath(null);
  }

  async function openFile(relPath: string): Promise<void> {
    if (!desktop || !workspaceRoot) return;
    const existing = tabs.find((t) => t.relativePath === relPath);
    if (existing) {
      setActivePath(relPath);
      return;
    }
    const content = await desktop.readFile(workspaceRoot, relPath);
    setTabs((prev) => [...prev, { relativePath: relPath, content, dirty: false }]);
    setActivePath(relPath);
  }

  async function saveActiveFile(): Promise<void> {
    if (!desktop || !workspaceRoot || !activeTab) return;
    await desktop.writeFile(workspaceRoot, activeTab.relativePath, activeTab.content);
    setTabs((prev) =>
      prev.map((t) => (t.relativePath === activeTab.relativePath ? { ...t, dirty: false } : t))
    );
    setAiStatus(`Saved ${activeTab.relativePath}`);
  }

  function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      ...extra,
      ...(engineToken ? { authorization: `Bearer ${engineToken}` } : {}),
    };
  }

  async function indexWorkspace(): Promise<void> {
    if (!workspaceRoot) return;
    setAiStatus('Indexing workspace...');
    const res = await fetch(`${engineUrl}/workspaces/index`, {
      method: 'POST',
      headers: authHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ workspaceRoot }),
    });
    if (res.ok) {
      const data = (await res.json()) as { indexedFiles: number; totalChunks: number };
      setAiStatus(`Indexed ${data.indexedFiles} file(s), ${data.totalChunks} chunks`);
    }
  }

  async function runTerminal(approved = false, cmdOverride?: string): Promise<void> {
    if (!desktop || !workspaceRoot) return;
    const cmd = (cmdOverride ?? terminalCmd).trim();
    if (!cmd) return;
    setTerminalLog((prev) => `${prev}$ ${cmd}\n`);
    const res = await desktop.runCommand(workspaceRoot, cmd, approved);
    if (res.requiresApproval) {
      setTermPendingCmd(cmd);
      setTerminalLog((prev) => `${prev}[blocked] ${res.output}\n`);
      return;
    }
    setTermPendingCmd(null);
    setTerminalLog((prev) => `${prev}${res.output}\n`);
  }

  function handleAgentEvent(event: AgentEvent): void {
    if (event.type === 'status') {
      setAiStatus(event.detail || event.status);
    } else if (event.type === 'text_delta') {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant') {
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
      setAiStatus('Completed');
      setIsRunning(false);
    } else if (event.type === 'error') {
      setMessages((prev) => [...prev, { id: `err-${Date.now()}`, role: 'system', text: `Error: ${event.message}` }]);
      setAiStatus('Error');
      setIsRunning(false);
    }
  }

  async function sendPrompt(approvedToolCallIds?: string[]): Promise<void> {
    const trimmed = prompt.trim();
    if ((!trimmed && !approvedToolCallIds?.length) || !workspaceRoot) return;
    if (trimmed) {
      setMessages((prev) => [...prev, { id: `usr-${Date.now()}`, role: 'user', text: trimmed }]);
    }
    setApproval(null);
    setIsRunning(true);
    setAiStatus('Running...');

    const activeFile: ActiveFileContext | undefined = activeTab
      ? {
          relativePath: activeTab.relativePath,
          language: detectLanguage(activeTab.relativePath),
          content: activeTab.content,
          selection,
        }
      : undefined;

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`${engineUrl}/agent/run`, {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          workspaceRoot,
          mode,
          prompt: trimmed || 'Continue with approved tool execution.',
          modelConfigId: selectedModelId,
          activeFile,
          approvedToolCallIds,
        }),
        signal: controller.signal,
      });
      if (!res.body) throw new Error('Engine stream unavailable');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const parsed = JSON.parse(line) as { event: AgentEvent };
          handleAgentEvent(parsed.event);
        }
      }
      if (trimmed) setPrompt('');
    } catch (err) {
      if (!controller.signal.aborted) {
        handleAgentEvent({ type: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      setIsRunning(false);
    }
  }

  async function applyPatch(patch: ProposedPatch): Promise<void> {
    if (!workspaceRoot) return;
    const res = await fetch(`${engineUrl}/patches/apply`, {
      method: 'POST',
      headers: authHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ workspaceRoot, patch }),
    });
    if (res.ok) {
      const body = (await res.json()) as { patch: ProposedPatch };
      setPatches((prev) => prev.map((p) => (p.id === body.patch.id ? body.patch : p)));
      setTabs((prev) =>
        prev.map((t) =>
          t.relativePath === patch.relativePath ? { ...t, content: patch.proposedContent, dirty: false } : t
        )
      );
      setAiStatus(`Applied patch to ${patch.relativePath}`);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-[#0b0f17] text-slate-100">
      <header className="flex h-10 items-center justify-between border-b border-slate-800 bg-[#080b12] px-3 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-bold tracking-wider text-sky-400">BREXCODE AI</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
            {localOnlyMode ? 'Local-only' : 'Desktop IDE'}
          </span>
          <span className="max-w-md truncate font-mono text-[11px] text-slate-400">
            {workspaceRoot || 'No folder open'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void openFolder()}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] hover:bg-slate-800"
          >
            Open Folder
          </button>
          <button
            type="button"
            onClick={() => void indexWorkspace()}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] hover:bg-slate-800"
          >
            Index Repo
          </button>
          {activeTab?.dirty && (
            <button
              type="button"
              onClick={() => void saveActiveFile()}
              className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
            >
              Save (Ctrl+S)
            </button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Explorer */}
        <aside className="flex w-64 flex-col border-r border-slate-800 bg-[#0d121c]">
          <div className="border-b border-slate-800 p-2">
            <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">EXPLORER</div>
            <input
              type="text"
              value={fileFilter}
              onChange={(e) => setFileFilter(e.target.value)}
              placeholder="Filter files..."
              className="w-full rounded border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-200 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 font-mono text-[11px]">
            {visibleFiles.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => void openFile(f)}
                className={`block w-full truncate rounded px-2 py-1 text-left ${
                  activePath === f ? 'bg-sky-500/20 text-sky-300' : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </aside>

        {/* Editor + Terminal */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-9 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-[#080b12] px-2">
            {tabs.map((tab) => (
              <div
                key={tab.relativePath}
                className={`flex items-center gap-2 rounded-t px-2.5 py-1 text-xs ${
                  activePath === tab.relativePath
                    ? 'border-t-2 border-sky-400 bg-[#0b0f17] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <button type="button" onClick={() => setActivePath(tab.relativePath)} className="font-mono">
                  {tab.relativePath.split('/').pop()}
                  {tab.dirty ? ' •' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = tabs.filter((t) => t.relativePath !== tab.relativePath);
                    setTabs(next);
                    if (activePath === tab.relativePath) {
                      setActivePath(next[0]?.relativePath ?? null);
                    }
                  }}
                  className="text-slate-500 hover:text-slate-200"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="min-h-0 flex-1">
            {activeTab ? (
              <MonacoCodeEditor
                filePath={activeTab.relativePath}
                value={activeTab.content}
                onChange={(nextVal) =>
                  setTabs((prev) =>
                    prev.map((t) =>
                      t.relativePath === activeTab.relativePath ? { ...t, content: nextVal, dirty: true } : t
                    )
                  )
                }
                onSave={() => void saveActiveFile()}
                onSelectionChange={setSelection}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Select a file from Explorer to start editing in BrexCode AI.
              </div>
            )}
          </div>

          {/* Terminal */}
          <div className="flex h-44 flex-col border-t border-slate-800 bg-[#090d14]">
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1 text-[11px] text-slate-400">
              <span>TERMINAL</span>
              {termPendingCmd && (
                <button
                  type="button"
                  onClick={() => void runTerminal(true, termPendingCmd)}
                  className="rounded bg-amber-600 px-2 py-0.5 text-[10px] text-white"
                >
                  Approve Command
                </button>
              )}
            </div>
            <pre className="flex-1 overflow-y-auto px-3 py-1.5 font-mono text-[11px] text-slate-300">
              {terminalLog}
            </pre>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runTerminal(false);
              }}
              className="flex border-t border-slate-800"
            >
              <input
                type="text"
                value={terminalCmd}
                onChange={(e) => setTerminalCmd(e.target.value)}
                placeholder="Run command inside workspace..."
                className="flex-1 bg-transparent px-3 py-1.5 font-mono text-xs text-slate-100 focus:outline-none"
              />
              <button type="submit" className="bg-slate-800 px-3 text-xs text-slate-200 hover:bg-slate-700">
                Run
              </button>
            </form>
          </div>
        </section>

        {/* BrexCode AI Panel */}
        <aside className="flex w-96 flex-col border-l border-slate-800 bg-[#0d121c]">
          <div className="flex items-center justify-between border-b border-slate-800 bg-[#080b12] px-3 py-2">
            <span className="text-xs font-semibold text-slate-100">BrexCode</span>
            <ModeSwitcher mode={mode} onChange={setMode} />
          </div>
          <div className="border-b border-slate-800 p-2.5">
            <ModelSelector
              models={models}
              selectedModelId={selectedModelId}
              localOnlyMode={localOnlyMode}
              onSelect={setSelectedModelId}
            />
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg px-3 py-2 text-xs whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-6 bg-blue-600/20 text-slate-100 ring-1 ring-blue-500/30'
                    : m.role === 'assistant'
                      ? 'mr-2 border border-slate-800 bg-slate-900 text-slate-200'
                      : 'border border-slate-800/60 bg-slate-950/60 text-slate-400'
                }`}
              >
                {m.text}
              </div>
            ))}
            {patches.map((p) => (
              <PatchCard
                key={p.id}
                patch={p}
                onApply={(patch) => void applyPatch(patch)}
                onInspectDiff={() => void openFile(p.relativePath)}
              />
            ))}
            {approval && (
              <ApprovalPrompt
                requestId={approval.requestId}
                summary={approval.summary}
                toolCall={approval.toolCall}
                onApprove={(id) => void sendPrompt([id])}
                onDeny={() => setApproval(null)}
              />
            )}
          </div>
          <div className="border-t border-slate-800 bg-[#080b12] p-3">
            <div className="mb-1.5 text-[11px] text-slate-400">{aiStatus}</div>
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendPrompt();
                  }
                }}
                placeholder={`Ask BrexCode (${mode} mode)...`}
                className="flex-1 resize-none rounded border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {isRunning ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="rounded bg-rose-600 px-3 text-xs font-medium text-white"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendPrompt()}
                  className="rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Send
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
