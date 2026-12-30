import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveFileContext,
  AgentEvent,
  AutoApproveConfig,
  ChatMessage,
  ConversationRecord,
  DiscoveredModel,
  InteractionMode,
  LocalServerRuntimeConfig,
  ModelConfig,
  ModelTestResult,
  ProposedPatch,
  ProviderKind,
  SystemMetrics,
  TokenUsage,
} from '@brexcode/shared-types';
import {
  autoApproveToToolPolicies,
  DEFAULT_AUTO_APPROVE,
  DEFAULT_LOCAL_RUNTIME_CONFIG,
  type TaskStatus,
  type TimelineItem,
} from '@brexcode/ui-components';
import { buildLastPromptFromTimeline, sumUsage, timelineFromSavedMessages } from '../utils/streamBuffer.js';

interface VsCodeApi {
  postMessage(message: unknown): void;
}

interface DesktopBridgeHost {
  engineUrl?: string;
  authToken?: string;
  workspaceRoot?: string;
  workspaceName?: string;
  standalone?: boolean;
}

interface WebView2ChromeHost {
  webview?: {
    postMessage?: (message: string) => void;
    addEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
    removeEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  };
}

declare function acquireVsCodeApi(): VsCodeApi;

function getDesktopBridgeHost(): DesktopBridgeHost | undefined {
  return (window as unknown as { __BREXCODE_DESKTOP_HOST__?: DesktopBridgeHost })
    .__BREXCODE_DESKTOP_HOST__;
}

function postToDesktopHost(message: Record<string, unknown>): boolean {
  const webview = (window as unknown as { chrome?: WebView2ChromeHost }).chrome?.webview;
  if (typeof webview?.postMessage === 'function') {
    webview.postMessage(JSON.stringify(message));
    return true;
  }
  return false;
}

const DEFAULT_ENGINE_URL = 'http://127.0.0.1:4389';
const AUTO_APPROVE_STORAGE_KEY = 'brexcode.autoApprove.v1';

function loadSavedAutoApprove(): AutoApproveConfig {
  try {
    const raw = window.localStorage.getItem(AUTO_APPROVE_STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_APPROVE;
    const parsed = JSON.parse(raw) as Partial<AutoApproveConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      readFiles: parsed.readFiles !== undefined ? Boolean(parsed.readFiles) : true,
      editFiles: Boolean(parsed.editFiles),
      executeSafeCommands: Boolean(parsed.executeSafeCommands),
      useMcp: Boolean(parsed.useMcp),
    };
  } catch {
    return DEFAULT_AUTO_APPROVE;
  }
}

export type DrawerView = 'none' | 'models' | 'history';
export type AppViewMode = 'sidebar' | 'studio' | 'models';

function detectInitialViewMode(): AppViewMode {
  try {
    const rootView = document.getElementById('root')?.dataset.view;
    if (rootView === 'studio' || rootView === 'models') return rootView;
    const param = new URLSearchParams(window.location.search).get('view');
    if (param === 'studio' || param === 'models') return param;
  } catch {
    // Ignore restricted DOM environments
  }
  return 'sidebar';
}

export function useBrexcodeController() {
  const vscodeRef = useRef<VsCodeApi | null>(null);
  if (vscodeRef.current === null && typeof acquireVsCodeApi === 'function') {
    vscodeRef.current = acquireVsCodeApi();
  }
  const inWebview = Boolean(vscodeRef.current);

  const desktopHost = useMemo(() => getDesktopBridgeHost(), []);
  const inDesktopHost = Boolean(desktopHost?.standalone);

  const engineUrl = useMemo(() => {
    const param = new URLSearchParams(window.location.search).get('engineUrl');
    return param || desktopHost?.engineUrl || DEFAULT_ENGINE_URL;
  }, [desktopHost?.engineUrl]);

  const apiHeaders = useCallback(
    (extra: Record<string, string> = {}): Record<string, string> => ({
      ...extra,
      ...(desktopHost?.authToken ? { authorization: `Bearer ${desktopHost.authToken}` } : {}),
    }),
    [desktopHost?.authToken]
  );

  const [workspaceRoot, setWorkspaceRoot] = useState<string>(
    () => desktopHost?.workspaceRoot || '.'
  );
  const [mode, setMode] = useState<InteractionMode>('ask');
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [localOnlyMode, setLocalOnlyMode] = useState<boolean>(false);
  const [credentialStatus, setCredentialStatus] = useState<Record<string, boolean>>({});
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [testResult, setTestResult] = useState<ModelTestResult | null>(null);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>();
  const [activeFile, setActiveFile] = useState<ActiveFileContext | null>(null);
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);

  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [prompt, setPrompt] = useState<string>('');
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('idle');
  const [statusDetail, setStatusDetail] = useState<string>('Ready');
  const [usage, setUsage] = useState<TokenUsage>({});
  const [autoApprove, setAutoApproveState] = useState<AutoApproveConfig>(loadSavedAutoApprove);

  const [drawer, setDrawer] = useState<DrawerView>('none');
  const [showFilePicker, setShowFilePicker] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<AppViewMode>(detectInitialViewMode);
  const [workspaceName, setWorkspaceName] = useState<string>(
    () => desktopHost?.workspaceName || ''
  );
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null);
  const [localRuntime, setLocalRuntime] = useState<LocalServerRuntimeConfig>(
    DEFAULT_LOCAL_RUNTIME_CONFIG
  );
  const [pickedGgufPath, setPickedGgufPath] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeAssistantIdRef = useRef<string | null>(null);
  const pendingDeltaRef = useRef<string>('');
  const pendingRafRef = useRef<number | null>(null);

  const setAutoApprove = useCallback((next: AutoApproveConfig) => {
    setAutoApproveState(next);
    try {
      window.localStorage.setItem(AUTO_APPROVE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / CSP restrictions
    }
  }, []);

  const flushPendingDeltas = useCallback(() => {
    if (pendingRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pendingRafRef.current);
      pendingRafRef.current = null;
    }
    const delta = pendingDeltaRef.current;
    if (!delta) return;
    pendingDeltaRef.current = '';

    let targetId = activeAssistantIdRef.current;
    if (!targetId) {
      targetId = `asst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      activeAssistantIdRef.current = targetId;
    }

    setTimeline((prev) => {
      let found = false;
      const next = prev.map((item) => {
        if (item.kind === 'assistant' && item.id === targetId) {
          found = true;
          return { ...item, text: item.text + delta, streaming: true };
        }
        return item;
      });
      if (found) return next;
      return [...prev, { kind: 'assistant', id: targetId, text: delta, streaming: true }];
    });
  }, []);

  const scheduleDeltaFlush = useCallback(
    (delta: string) => {
      pendingDeltaRef.current += delta;
      if (typeof requestAnimationFrame !== 'function') {
        flushPendingDeltas();
        return;
      }
      if (pendingRafRef.current === null) {
        pendingRafRef.current = requestAnimationFrame(() => {
          pendingRafRef.current = null;
          flushPendingDeltas();
        });
      }
    },
    [flushPendingDeltas]
  );

  const finalizeActiveAssistant = useCallback(() => {
    flushPendingDeltas();
    const targetId = activeAssistantIdRef.current;
    activeAssistantIdRef.current = null;
    setTimeline((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.kind === 'assistant' && (item.id === targetId || item.streaming)) {
          changed = true;
          return { ...item, streaming: false };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [flushPendingDeltas]);

  const handleAgentEvent = useCallback(
    (ev: AgentEvent) => {
      switch (ev.type) {
        case 'status': {
          const detail = ev.detail || ev.status;
          setStatusDetail(detail);
          if (ev.status === 'cancelled') {
            finalizeActiveAssistant();
            setTaskStatus('cancelled');
          } else if (ev.status === 'awaiting_approval') {
            setTaskStatus('awaiting_approval');
          } else if (ev.status === 'failed') {
            setTaskStatus('failed');
          } else if (ev.status === 'completed') {
            setTaskStatus('completed');
          } else {
            setTaskStatus('running');
            setTimeline((prev) => {
              const last = prev[prev.length - 1];
              if (last?.kind === 'status') {
                const updated = prev.slice();
                updated[updated.length - 1] = {
                  ...last,
                  agentStatus: ev.status,
                  detail,
                };
                return updated;
              }
              return [
                ...prev,
                { kind: 'status', id: `status-${Date.now()}`, agentStatus: ev.status, detail },
              ];
            });
          }
          break;
        }
        case 'text_delta': {
          scheduleDeltaFlush(ev.delta);
          break;
        }
        case 'usage': {
          setUsage((prev) => sumUsage(prev, ev.usage));
          break;
        }
        case 'tool_start': {
          finalizeActiveAssistant();
          setStatusDetail(`Running tool: ${ev.toolCall.name}`);
          setTimeline((prev) => [
            ...prev,
            {
              kind: 'tool',
              id: `tool-${ev.toolCall.id}`,
              toolCall: ev.toolCall,
              startedAt: Date.now(),
            },
          ]);
          break;
        }
        case 'tool_result': {
          setTimeline((prev) => {
            let updated = false;
            const next = prev.map((item) => {
              if (item.kind === 'tool' && item.toolCall.id === ev.result.toolCallId) {
                updated = true;
                return { ...item, result: ev.result };
              }
              return item;
            });
            return updated ? next : prev;
          });
          break;
        }
        case 'patch_proposed': {
          finalizeActiveAssistant();
          setTimeline((prev) => {
            const exists = prev.some(
              (item) => item.kind === 'patch' && item.patch.id === ev.patch.id
            );
            if (exists) {
              return prev.map((item) =>
                item.kind === 'patch' && item.patch.id === ev.patch.id
                  ? { ...item, patch: ev.patch }
                  : item
              );
            }
            return [...prev, { kind: 'patch', id: `patch-${ev.patch.id}`, patch: ev.patch }];
          });
          break;
        }
        case 'approval_required': {
          finalizeActiveAssistant();
          setTaskStatus('awaiting_approval');
          setStatusDetail(`Approval required: ${ev.summary}`);
          setTimeline((prev) => [
            ...prev,
            {
              kind: 'approval',
              id: `appr-${ev.requestId}`,
              requestId: ev.requestId,
              summary: ev.summary,
              toolCall: ev.toolCall,
            },
          ]);
          break;
        }
        case 'completed': {
          finalizeActiveAssistant();
          setTaskStatus('completed');
          setStatusDetail('Completed');
          if (ev.patches.length > 0) {
            const byId = new Map(ev.patches.map((p) => [p.id, p]));
            setTimeline((prev) =>
              prev.map((item) =>
                item.kind === 'patch' && byId.has(item.patch.id)
                  ? { ...item, patch: byId.get(item.patch.id)! }
                  : item
              )
            );
          }
          break;
        }
        case 'error': {
          finalizeActiveAssistant();
          setTaskStatus('failed');
          setStatusDetail(`Error: ${ev.message}`);
          setTimeline((prev) => [
            ...prev,
            { kind: 'error', id: `err-${Date.now()}`, message: ev.message },
          ]);
          break;
        }
      }
    },
    [finalizeActiveAssistant, scheduleDeltaFlush]
  );

  const bootstrapStandalone = useCallback(
    async (rootOverride?: string) => {
      const targetRoot = rootOverride ?? workspaceRoot;
      try {
        const mRes = await fetch(`${engineUrl}/models`, { headers: apiHeaders() });
        if (mRes.ok) {
          const mBody = (await mRes.json()) as { models?: ModelConfig[]; localOnlyMode?: boolean };
          const list = mBody.models ?? [];
          setModels(list);
          setLocalOnlyMode(Boolean(mBody.localOnlyMode));
          setSelectedModelId((prev) => prev || list.find((m) => m.enabled)?.id || list[0]?.id || '');

          const refs = list
            .map((m) => m.credentialRef)
            .filter((r): r is string => Boolean(r))
            .join(',');
          if (refs) {
            const sRes = await fetch(
              `${engineUrl}/credentials/status?refs=${encodeURIComponent(refs)}`,
              { headers: apiHeaders() }
            );
            if (sRes.ok) {
              const sBody = (await sRes.json()) as { status?: Record<string, boolean> };
              setCredentialStatus(sBody.status ?? {});
            }
          }
        }
        const cRes = await fetch(
          `${engineUrl}/conversations?workspaceRoot=${encodeURIComponent(targetRoot)}`,
          { headers: apiHeaders() }
        );
        if (cRes.ok) {
          const cBody = (await cRes.json()) as { conversations?: ConversationRecord[] };
          setConversations(cBody.conversations ?? []);
        }
        const [rtRes, sysRes] = await Promise.all([
          fetch(`${engineUrl}/settings/local-runtime`, { headers: apiHeaders() }),
          fetch(`${engineUrl}/system/metrics`, { headers: apiHeaders() }),
        ]);
        if (rtRes.ok) {
          const rtBody = (await rtRes.json()) as { runtime?: LocalServerRuntimeConfig };
          if (rtBody.runtime) setLocalRuntime(rtBody.runtime);
        }
        if (sysRes.ok) {
          setSystemMetrics((await sysRes.json()) as SystemMetrics);
        }
      } catch {
        setStatusDetail('Standalone engine unreachable');
      }
    },
    [apiHeaders, engineUrl, workspaceRoot]
  );

  useEffect(() => {
    if (!inWebview) {
      void bootstrapStandalone();
      if (!inDesktopHost) return;

      const webview = (window as unknown as { chrome?: WebView2ChromeHost }).chrome?.webview;
      const onDesktopMessage = (ev: { data: unknown }) => {
        const raw = ev.data;
        const msg = (
          typeof raw === 'string' ? JSON.parse(raw) : raw
        ) as Record<string, unknown> | null;
        if (!msg?.type) return;
        if (msg.type === 'workspace_changed' && typeof msg.workspaceRoot === 'string') {
          setWorkspaceRoot(msg.workspaceRoot);
          if (typeof msg.workspaceName === 'string') setWorkspaceName(msg.workspaceName);
          startNewTask();
          void bootstrapStandalone(msg.workspaceRoot);
        } else if (msg.type === 'gguf_file_picked' && typeof msg.filePath === 'string') {
          setPickedGgufPath(msg.filePath);
        } else if (msg.type === 'agent_event' && msg.event) {
          handleAgentEvent(msg.event as AgentEvent);
        }
      };
      webview?.addEventListener?.('message', onDesktopMessage);
      return () => {
        webview?.removeEventListener?.('message', onDesktopMessage);
      };
    }

    const listener = (event: MessageEvent<Record<string, unknown>>) => {
      const msg = event.data;
      if (!msg?.type) return;

      if (msg.type === 'init') {
        const loaded = (msg.models as ModelConfig[]) ?? [];
        setModels(loaded);
        setLocalOnlyMode(Boolean(msg.localOnlyMode));
        setCredentialStatus((msg.credentialStatus as Record<string, boolean>) ?? {});
        setActiveFile((msg.activeFile as ActiveFileContext) ?? null);
        setConversations((msg.conversations as ConversationRecord[]) ?? []);
        if (typeof msg.workspaceName === 'string') {
          setWorkspaceName(msg.workspaceName);
        }
        if (msg.localRuntime && typeof msg.localRuntime === 'object') {
          setLocalRuntime(msg.localRuntime as LocalServerRuntimeConfig);
        }
        if (msg.systemMetrics && typeof msg.systemMetrics === 'object') {
          setSystemMetrics(msg.systemMetrics as SystemMetrics);
        }
        if (typeof msg.activeConversationId === 'string') {
          setActiveConversationId(msg.activeConversationId);
        }
        setSelectedModelId(
          (prev) => prev || loaded.find((m) => m.enabled)?.id || loaded[0]?.id || ''
        );
      } else if (msg.type === 'models_updated') {
        const loaded = (msg.models as ModelConfig[]) ?? [];
        setModels(loaded);
        setLocalOnlyMode(Boolean(msg.localOnlyMode));
        setCredentialStatus((msg.credentialStatus as Record<string, boolean>) ?? {});
        setSelectedModelId((prev) =>
          loaded.some((m) => m.id === prev) ? prev : loaded[0]?.id || ''
        );
      } else if (msg.type === 'conversations_updated') {
        setConversations((msg.conversations as ConversationRecord[]) ?? []);
      } else if (msg.type === 'conversation_loaded') {
        finalizeActiveAssistant();
        setActiveConversationId(String(msg.conversationId));
        setTimeline(timelineFromSavedMessages((msg.messages as ChatMessage[]) ?? []));
        setUsage({});
        setTaskStatus('idle');
        setStatusDetail('Loaded session');
        setDrawer('none');
      } else if (msg.type === 'workspace_files') {
        setWorkspaceFiles((msg.files as string[]) ?? []);
      } else if (msg.type === 'models_discovered') {
        setDiscoveredModels((msg.models as DiscoveredModel[]) ?? []);
      } else if (msg.type === 'model_test_result') {
        setTestResult((msg.result as ModelTestResult) ?? null);
      } else if (msg.type === 'active_file') {
        setActiveFile((msg.activeFile as ActiveFileContext) ?? null);
      } else if (msg.type === 'prefill_prompt') {
        if (msg.mode) setMode(msg.mode as InteractionMode);
        if (typeof msg.prompt === 'string') setPrompt(msg.prompt);
      } else if (msg.type === 'agent_event') {
        if (typeof msg.conversationId === 'string') {
          setActiveConversationId(msg.conversationId);
        }
        handleAgentEvent(msg.event as AgentEvent);
      } else if (msg.type === 'patch_updated') {
        const nextPatch = msg.patch as ProposedPatch;
        setTimeline((prev) =>
          prev.map((item) =>
            item.kind === 'patch' && item.patch.id === nextPatch.id
              ? { ...item, patch: nextPatch }
              : item
          )
        );
      } else if (msg.type === 'git_intelligence_result') {
        const label = String(msg.action ?? 'git').replace('_', ' ');
        setTimeline((prev) => [
          ...prev,
          {
            kind: 'assistant',
            id: `git-${Date.now()}`,
            text: `**Git (${label})**\n\n${String(msg.result ?? '')}`,
          },
        ]);
        setTaskStatus('completed');
        setStatusDetail('Ready');
      } else if (msg.type === 'system_metrics') {
        if (msg.metrics && typeof msg.metrics === 'object') {
          setSystemMetrics(msg.metrics as SystemMetrics);
        }
      } else if (msg.type === 'local_runtime_updated') {
        if (msg.runtime && typeof msg.runtime === 'object') {
          setLocalRuntime(msg.runtime as LocalServerRuntimeConfig);
        }
      } else if (msg.type === 'gguf_file_picked') {
        if (typeof msg.filePath === 'string') {
          setPickedGgufPath(msg.filePath);
        }
      }
    };

    window.addEventListener('message', listener);
    vscodeRef.current?.postMessage({ type: 'ready' });
    return () => {
      window.removeEventListener('message', listener);
      if (pendingRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(pendingRafRef.current);
      }
    };
  }, [bootstrapStandalone, finalizeActiveAssistant, handleAgentEvent, inWebview]);

  const executeRun = useCallback(
    async (
      text: string,
      opts?: { approvedCallId?: string; overrideMode?: InteractionMode; clearInput?: boolean }
    ) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const runMode = opts?.overrideMode ?? mode;
      const toolPolicies = autoApproveToToolPolicies(autoApprove);

      if (opts?.overrideMode) setMode(opts.overrideMode);
      if (opts?.clearInput) setPrompt('');

      setTaskStatus('running');
      setStatusDetail('Starting...');
      if (!opts?.approvedCallId) {
        setTimeline((prev) => [
          ...prev,
          {
            kind: 'user',
            id: `usr-${Date.now()}`,
            text: trimmed,
            ...(attachedFiles.length > 0 ? { attachedFiles: [...attachedFiles] } : {}),
          },
        ]);
      }

      if (inWebview) {
        vscodeRef.current?.postMessage({
          type: 'run_agent',
          mode: runMode,
          prompt: trimmed,
          modelConfigId: selectedModelId || undefined,
          conversationId: activeConversationId,
          attachedFiles,
          approvedToolCallIds: opts?.approvedCallId ? [opts.approvedCallId] : undefined,
          toolPolicies,
        });
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch(`${engineUrl}/agent/run`, {
          method: 'POST',
          headers: apiHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({
            workspaceRoot,
            conversationId: activeConversationId,
            mode: runMode,
            prompt: trimmed,
            modelConfigId: selectedModelId || undefined,
            approvedToolCallIds: opts?.approvedCallId ? [opts.approvedCallId] : undefined,
            toolPolicies,
          }),
          signal: controller.signal,
        });
        if (!res.body) throw new Error('Stream body missing');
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
            const parsed = JSON.parse(line) as { conversationId?: string; event: AgentEvent };
            if (parsed.conversationId) setActiveConversationId(parsed.conversationId);
            handleAgentEvent(parsed.event);
          }
        }
        await bootstrapStandalone();
      } catch (err) {
        if (!controller.signal.aborted) {
          handleAgentEvent({
            type: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
    [
      activeConversationId,
      attachedFiles,
      autoApprove,
      bootstrapStandalone,
      engineUrl,
      handleAgentEvent,
      inWebview,
      mode,
      selectedModelId,
    ]
  );

  const stopRun = useCallback(() => {
    finalizeActiveAssistant();
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'cancel_agent' });
    } else {
      abortControllerRef.current?.abort();
    }
    setTaskStatus('cancelled');
    setStatusDetail('Stopped');
  }, [finalizeActiveAssistant, inWebview]);

  const startNewTask = useCallback(() => {
    if (taskStatus === 'running') {
      stopRun();
    }
    activeAssistantIdRef.current = null;
    pendingDeltaRef.current = '';
    setActiveConversationId(undefined);
    setTimeline([]);
    setAttachedFiles([]);
    setUsage({});
    setTaskStatus('idle');
    setStatusDetail('Ready');
    setDrawer('none');
  }, [stopRun, taskStatus]);

  const openFilePicker = useCallback(() => {
    setShowFilePicker(true);
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'list_workspace_files' });
    } else {
      void fetch(
        `${engineUrl}/workspaces/files?workspaceRoot=${encodeURIComponent(workspaceRoot)}`,
        { headers: apiHeaders() }
      )
        .then((r) => (r.ok ? r.json() : { files: [] }))
        .then((d: { files?: string[] }) => setWorkspaceFiles(d.files ?? []))
        .catch(() => {});
    }
  }, [engineUrl, inWebview]);

  const loadConversation = useCallback(
    async (conversationId: string) => {
      if (inWebview) {
        vscodeRef.current?.postMessage({ type: 'load_conversation', conversationId });
        return;
      }
      const res = await fetch(
        `${engineUrl}/conversations/messages?conversationId=${encodeURIComponent(conversationId)}`,
        { headers: apiHeaders() }
      );
      if (res.ok) {
        const body = (await res.json()) as { messages?: ChatMessage[] };
        setActiveConversationId(conversationId);
        setTimeline(timelineFromSavedMessages(body.messages ?? []));
        setUsage({});
        setTaskStatus('idle');
        setDrawer('none');
      }
    },
    [engineUrl, inWebview]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (inWebview) {
        vscodeRef.current?.postMessage({ type: 'delete_conversation', conversationId });
      } else {
        await fetch(
          `${engineUrl}/conversations?conversationId=${encodeURIComponent(conversationId)}`,
          { method: 'DELETE', headers: apiHeaders() }
        );
        await bootstrapStandalone();
      }
      if (conversationId === activeConversationId) {
        startNewTask();
      }
    },
    [activeConversationId, bootstrapStandalone, engineUrl, inWebview, startNewTask]
  );

  const indexWorkspace = useCallback(async () => {
    setStatusDetail('Indexing codebase...');
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'index_workspace' });
      setStatusDetail('Workspace index triggered');
      return;
    }
    const res = await fetch(`${engineUrl}/workspaces/index`, {
      method: 'POST',
      headers: apiHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ workspaceRoot }),
    });
    if (res.ok) {
      const summary = (await res.json()) as { indexedFiles: number; totalChunks: number };
      setStatusDetail(`Indexed ${summary.indexedFiles} file(s), ${summary.totalChunks} chunks`);
    }
  }, [engineUrl, inWebview]);

  const runGitAction = useCallback(
    async (action: 'explain_diff' | 'commit_message' | 'code_review') => {
      setStatusDetail(`Running git ${action.replace('_', ' ')}...`);
      setTaskStatus('running');
      if (inWebview) {
        vscodeRef.current?.postMessage({
          type: 'git_intelligence',
          action,
          modelConfigId: selectedModelId || undefined,
        });
        return;
      }
      try {
        const res = await fetch(`${engineUrl}/git/intelligence`, {
          method: 'POST',
          headers: apiHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({
            workspaceRoot,
            action,
            modelConfigId: selectedModelId || undefined,
          }),
        });
        const body = (await res.json()) as { result?: string };
        setTimeline((prev) => [
          ...prev,
          {
            kind: 'assistant',
            id: `git-${Date.now()}`,
            text: `**Git (${action.replace('_', ' ')})**\n\n${body.result ?? 'No changes.'}`,
          },
        ]);
        setTaskStatus('completed');
        setStatusDetail('Ready');
      } catch (err) {
        handleAgentEvent({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [engineUrl, handleAgentEvent, inWebview, selectedModelId]
  );

  const runSlashCommand = useCallback(
    (command: string) => {
      setPrompt('');
      if (command === '/new') {
        startNewTask();
      } else if (command === '/index') {
        void indexWorkspace();
      } else if (command === '/diff') {
        void runGitAction('explain_diff');
      } else if (command === '/review') {
        void runGitAction('code_review');
      } else if (command === '/commit') {
        void runGitAction('commit_message');
      }
    },
    [indexWorkspace, runGitAction, startNewTask]
  );

  const submitPrompt = useCallback(() => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    if (trimmed === '/new' || trimmed === '/index' || trimmed === '/diff' || trimmed === '/review' || trimmed === '/commit') {
      runSlashCommand(trimmed);
      return;
    }
    void executeRun(trimmed, { clearInput: true });
  }, [executeRun, prompt, runSlashCommand]);

  const retryLast = useCallback(() => {
    const last = buildLastPromptFromTimeline(timeline);
    if (last) {
      void executeRun(last);
    }
  }, [executeRun, timeline]);

  const handlePatchAction = useCallback(
    async (action: 'apply' | 'rollback' | 'inspect', patch: ProposedPatch) => {
      if (inWebview) {
        const msgType =
          action === 'apply'
            ? 'apply_patch'
            : action === 'rollback'
              ? 'rollback_patch'
              : 'inspect_diff';
        vscodeRef.current?.postMessage({ type: msgType, patch });
        return;
      }
      if (action === 'apply') {
        const res = await fetch(`${engineUrl}/patches/apply`, {
          method: 'POST',
          headers: apiHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ workspaceRoot, patch }),
        });
        if (res.ok) {
          const body = (await res.json()) as { patch: ProposedPatch };
          setTimeline((prev) =>
            prev.map((item) =>
              item.kind === 'patch' && item.patch.id === body.patch.id
                ? { ...item, patch: body.patch }
                : item
            )
          );
        }
      } else if (action === 'rollback') {
        const res = await fetch(`${engineUrl}/patches/rollback`, {
          method: 'POST',
          headers: apiHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ workspaceRoot, snapshotId: patch.id }),
        });
        if (res.ok) {
          setTimeline((prev) =>
            prev.map((item) =>
              item.kind === 'patch' && item.patch.id === patch.id
                ? { ...item, patch: { ...patch, state: 'generated' } }
                : item
            )
          );
        }
      }
    },
    [engineUrl, inWebview]
  );

  const approveToolCall = useCallback(
    (requestId: string) => {
      setTimeline((prev) =>
        prev.map((item) =>
          item.kind === 'approval' && item.requestId === requestId
            ? { ...item, resolved: 'approved' }
            : item
        )
      );
      const last = buildLastPromptFromTimeline(timeline);
      if (last) {
        void executeRun(last, { approvedCallId: requestId });
      }
    },
    [executeRun, timeline]
  );

  const denyToolCall = useCallback((requestId: string) => {
    setTimeline((prev) =>
      prev.map((item) =>
        item.kind === 'approval' && item.requestId === requestId
          ? { ...item, resolved: 'denied' }
          : item
      )
    );
    setTaskStatus('cancelled');
    setStatusDetail('Tool execution denied by user');
  }, []);

  const modelActions = useMemo(
    () => ({
      toggleLocalOnly: (enabled: boolean) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({ type: 'set_local_only', enabled });
        } else {
          void fetch(`${engineUrl}/settings/local-only`, {
            method: 'POST',
            headers: apiHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify({ enabled }),
          }).then(() => bootstrapStandalone());
        }
      },
      registerModel: (model: ModelConfig) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({ type: 'register_model', model });
        } else {
          void fetch(`${engineUrl}/models/register`, {
            method: 'POST',
            headers: apiHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify(model),
          }).then(() => bootstrapStandalone());
        }
      },
      deleteModel: (id: string) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({ type: 'delete_model', id });
        } else {
          void fetch(`${engineUrl}/models?id=${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: apiHeaders(),
          }).then(() => bootstrapStandalone());
        }
      },
      discoverModels: (provider: ProviderKind, baseUrl?: string, credentialRef?: string) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({
            type: 'discover_models',
            provider,
            baseUrl,
            credentialRef,
          });
        } else {
          void fetch(`${engineUrl}/models/discover`, {
            method: 'POST',
            headers: apiHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify({ provider, baseUrl, credentialRef }),
          })
            .then((r) => (r.ok ? r.json() : { models: [] }))
            .then((d: { models?: DiscoveredModel[] }) => setDiscoveredModels(d.models ?? []));
        }
      },
      testModel: (model: ModelConfig) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({ type: 'test_model', model });
        } else {
          void fetch(`${engineUrl}/models/test`, {
            method: 'POST',
            headers: apiHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify(model),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((res: ModelTestResult | null) => setTestResult(res));
        }
      },
      saveCredential: (credentialRef: string, secret: string) => {
        if (inWebview) {
          vscodeRef.current?.postMessage({ type: 'save_credential', credentialRef, secret });
        } else {
          void fetch(`${engineUrl}/credentials`, {
            method: 'POST',
            headers: apiHeaders({ 'content-type': 'application/json' }),
            body: JSON.stringify({ credentialRef, secret }),
          }).then(() => bootstrapStandalone());
        }
      },
    }),
    [apiHeaders, bootstrapStandalone, engineUrl, inWebview]
  );

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) ?? models[0],
    [models, selectedModelId]
  );

  const hasCredential = useMemo(
    () =>
      !selectedModel?.credentialRef || Boolean(credentialStatus[selectedModel.credentialRef]),
    [credentialStatus, selectedModel]
  );

  const taskTitle = useMemo(() => {
    const firstUser = timeline.find((item) => item.kind === 'user');
    return firstUser?.kind === 'user' ? firstUser.text : '';
  }, [timeline]);

  const openAgentStudio = useCallback(() => {
    setDrawer('none');
    if (inWebview) {
      vscodeRef.current?.postMessage({
        type: 'open_agent_studio',
        conversationId: activeConversationId,
      });
    } else {
      setViewMode('studio');
    }
  }, [activeConversationId, inWebview]);

  const switchToIde = useCallback(
    (target: 'editor' | 'files' | 'terminal' = 'editor', relativePath?: string) => {
      setDrawer('none');
      if (inWebview) {
        vscodeRef.current?.postMessage({
          type: 'switch_to_ide',
          target,
          conversationId: activeConversationId,
          relativePath,
        });
      } else if (inDesktopHost) {
        postToDesktopHost({
          type: 'switch_to_ide',
          target,
          workspaceRoot,
          conversationId: activeConversationId,
          relativePath,
        });
      } else {
        setViewMode('sidebar');
      }
    },
    [activeConversationId, inDesktopHost, inWebview, workspaceRoot]
  );

  const openWorkspaceFolder = useCallback(() => {
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'open_workspace_folder' });
    } else if (inDesktopHost) {
      postToDesktopHost({ type: 'open_workspace_folder' });
    }
  }, [inDesktopHost, inWebview]);

  const refreshSystemMetrics = useCallback(() => {
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'get_system_metrics' });
    } else {
      void fetch(`${engineUrl}/system/metrics`, { headers: apiHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((m: SystemMetrics | null) => {
          if (m) setSystemMetrics(m);
        })
        .catch(() => {});
    }
  }, [apiHeaders, engineUrl, inWebview]);

  const updateLocalRuntime = useCallback(
    (partial: Partial<LocalServerRuntimeConfig>) => {
      setLocalRuntime((prev) => ({ ...prev, ...partial }));
      if (inWebview) {
        vscodeRef.current?.postMessage({ type: 'set_local_runtime', runtime: partial });
      } else {
        void fetch(`${engineUrl}/settings/local-runtime`, {
          method: 'POST',
          headers: apiHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify(partial),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { runtime?: LocalServerRuntimeConfig } | null) => {
            if (d?.runtime) setLocalRuntime(d.runtime);
          })
          .catch(() => {});
      }
    },
    [apiHeaders, engineUrl, inWebview]
  );

  const pickGgufFile = useCallback(() => {
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'pick_gguf_file' });
    } else if (inDesktopHost) {
      postToDesktopHost({ type: 'pick_gguf_file' });
    }
  }, [inDesktopHost, inWebview]);

  const openModelsTab = useCallback(() => {
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'open_models_tab' });
    } else if (inDesktopHost) {
      setViewMode('studio');
      setDrawer('models');
    } else {
      setDrawer('none');
      setViewMode('models');
    }
  }, [inDesktopHost, inWebview]);

  const closeModelsTab = useCallback(() => {
    if (inWebview) {
      vscodeRef.current?.postMessage({ type: 'close_models_tab' });
    } else {
      setViewMode('sidebar');
    }
  }, [inWebview]);

  const metrics = useMemo(() => {
    let tools = 0;
    let patches = 0;
    for (const item of timeline) {
      if (item.kind === 'tool') tools += 1;
      else if (item.kind === 'patch') patches += 1;
    }
    return { tools, patches };
  }, [timeline]);

  return {
    mode,
    setMode,
    models,
    selectedModelId,
    setSelectedModelId,
    selectedModel,
    hasCredential,
    localOnlyMode,
    credentialStatus,
    discoveredModels,
    testResult,
    conversations,
    activeConversationId,
    activeFile,
    workspaceFiles,
    attachedFiles,
    setAttachedFiles,
    timeline,
    taskTitle,
    taskStatus,
    statusDetail,
    usage,
    metrics,
    autoApprove,
    setAutoApprove,
    viewMode,
    setViewMode,
    workspaceName,
    openAgentStudio,
    switchToIde,
    openWorkspaceFolder,
    systemMetrics,
    localRuntime,
    pickedGgufPath,
    refreshSystemMetrics,
    updateLocalRuntime,
    pickGgufFile,
    openModelsTab,
    closeModelsTab,
    drawer,
    setDrawer,
    showFilePicker,
    setShowFilePicker,
    prompt,
    setPrompt,
    submitPrompt,
    executeRun,
    stopRun,
    startNewTask,
    openFilePicker,
    loadConversation,
    deleteConversation,
    indexWorkspace,
    runSlashCommand,
    retryLast,
    handlePatchAction,
    approveToolCall,
    denyToolCall,
    modelActions,
  };
}
