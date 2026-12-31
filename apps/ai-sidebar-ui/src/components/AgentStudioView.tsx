import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  Code2,
  Cpu,
  Folder,
  FolderPlus,
  FolderTree,
  GitBranch,
  LayoutGrid,
  ListFilter,
  PanelLeft,
  Search,
  Settings,
  Sparkles,
  Square,
  SquarePen,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  DotBackground,
  SettingsCenterPanel,
} from '@brexcode/ui-components';
import type { useBrexcodeController } from '../hooks/useBrexcodeController.js';
import { ChatTimeline } from './ChatTimeline.js';
import { CommandSearchPalette } from './CommandSearchPalette.js';
import { PromptComposer } from './PromptComposer.js';

export type BrexcodeController = ReturnType<typeof useBrexcodeController>;

export interface AgentStudioViewProps {
  controller: BrexcodeController;
}

const SAVED_SESSIONS_KEY = 'brexcode.savedSessions.v1';

function loadSavedSessionIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export const AgentStudioView = React.memo(function AgentStudioView({
  controller: c,
}: AgentStudioViewProps): React.JSX.Element {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedSessionIds());

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage errors inside restricted contexts
    }
  }, [savedIds]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'b') {
        ev.preventDefault();
        setSidebarOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleSaved = (id: string): void => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const displayedSessions = useMemo(() => {
    if (!showSavedOnly) return c.conversations;
    return c.conversations.filter((conv) => savedIds.includes(conv.id));
  }, [c.conversations, showSavedOnly, savedIds]);

  const hasActiveTask = c.timeline.length > 0;
  const isRunning = c.taskStatus === 'running';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0e0e0e] text-[#d4d4d4] antialiased">
      {/* Left Navigation Sidebar */}
      {sidebarOpen && (
        <aside className="flex w-[252px] shrink-0 flex-col bg-[#0e0e0e] select-none">
          {/* Sidebar top toggle */}
          <div className="flex h-11 shrink-0 items-center justify-between px-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar (Ctrl+B)"
              aria-label="Collapse sidebar"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <PanelLeft size={16} strokeWidth={1.7} />
            </button>
          </div>

          {/* Primary actions */}
          <nav className="flex flex-col gap-0.5 px-2.5 text-[13px]">
            <button
              type="button"
              onClick={() => {
                setShowSavedOnly(false);
                c.startNewTask();
              }}
              className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[7px] px-2.5 text-left font-normal text-[#d4d4d4] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <SquarePen size={15} strokeWidth={1.7} className="shrink-0 text-[#a3a3a3]" />
              <span>New session</span>
            </button>

            <button
              type="button"
              onClick={() => {
                c.openFilePicker();
                setPaletteOpen(true);
              }}
              className="group flex h-8 w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 text-left font-normal text-[#d4d4d4] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <span className="flex items-center gap-2.5">
                <Search size={15} strokeWidth={1.7} className="shrink-0 text-[#a3a3a3]" />
                <span>Search</span>
              </span>
              <kbd className="rounded px-1 font-mono text-[10px] text-[#6e6e73] opacity-0 transition-opacity group-hover:opacity-100">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              aria-pressed={showSavedOnly}
              onClick={() => setShowSavedOnly((prev) => !prev)}
              className={`flex h-8 w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 text-left font-normal transition-colors ${
                showSavedOnly
                  ? 'bg-white/[0.08] text-[#ededed]'
                  : 'text-[#d4d4d4] hover:bg-white/[0.06] hover:text-[#ededed]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Bookmark size={15} strokeWidth={1.7} className="shrink-0 text-[#a3a3a3]" />
                <span>Saved</span>
              </span>
              {savedIds.length > 0 && (
                <span className="text-[11px] text-[#8a8a8e]">{savedIds.length}</span>
              )}
            </button>
          </nav>

          {/* Workspaces & sessions section */}
          <div className="mt-4 flex min-h-0 flex-1 flex-col px-2.5">
            <div className="flex h-8 shrink-0 items-center justify-between px-2.5 text-[13px] text-[#a3a3a3]">
              <button
                type="button"
                onClick={c.openWorkspaceFolder}
                title="Switch workspace folder"
                className="flex min-w-0 cursor-pointer items-center gap-2 text-left text-[#d4d4d4] transition-colors hover:text-[#ededed]"
              >
                <LayoutGrid size={14} strokeWidth={1.7} className="shrink-0 text-[#a3a3a3]" />
                <span className="truncate font-normal">
                  {c.workspaceName || 'All workspaces'}
                </span>
                <ChevronDown size={12} className="shrink-0 text-[#7c7c82]" />
              </button>

              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  title={showSavedOnly ? 'Show all sessions' : 'Filter saved sessions'}
                  onClick={() => setShowSavedOnly((prev) => !prev)}
                  className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-white/[0.06] hover:text-[#ededed] ${
                    showSavedOnly ? 'text-[#ededed]' : 'text-[#8a8a8e]'
                  }`}
                >
                  <ListFilter size={13} />
                </button>
                <button
                  type="button"
                  title="Open workspace folder"
                  onClick={c.openWorkspaceFolder}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-[#8a8a8e] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
                >
                  <FolderPlus size={13} />
                </button>
              </div>
            </div>

            <div className="mt-1 flex-1 space-y-0.5 overflow-y-auto pb-2">
              {displayedSessions.length === 0
                ? showSavedOnly && (
                    <div className="px-2.5 py-2 text-[12px] text-[#6e6e73]">No saved sessions</div>
                  )
                : displayedSessions.map((conv) => {
                    const active = conv.id === c.activeConversationId;
                    const saved = savedIds.includes(conv.id);
                    return (
                      <div
                        key={conv.id}
                        className={`group flex h-8 items-center justify-between gap-1.5 rounded-[7px] px-2.5 text-[13px] transition-colors ${
                          active
                            ? 'bg-white/[0.09] text-[#ededed]'
                            : 'text-[#a3a3a3] hover:bg-white/[0.05] hover:text-[#ededed]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            c.setDrawer('none');
                            void c.loadConversation(conv.id);
                          }}
                          className="min-w-0 flex-1 cursor-pointer truncate text-left"
                        >
                          {conv.title || 'Untitled session'}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label={saved ? 'Remove bookmark' : 'Save session'}
                            onClick={() => toggleSaved(conv.id)}
                            className={`inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-white/[0.08] ${
                              saved ? 'text-[#ededed]' : 'text-[#8a8a8e]'
                            }`}
                          >
                            <Bookmark size={11} fill={saved ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete session"
                            onClick={() => void c.deleteConversation(conv.id)}
                            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#8a8a8e] hover:bg-white/[0.08] hover:text-[#f87171]"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
            </div>
          </div>

          {/* Bottom footer actions */}
          <div className="mt-auto flex items-center gap-2 p-2.5">
            <button
              type="button"
              onClick={() => c.setDrawer(c.drawer === 'models' ? 'none' : 'models')}
              className={`inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium transition-colors ${
                c.drawer === 'models'
                  ? 'bg-white text-[#111111]'
                  : 'bg-[#ededed] text-[#111111] hover:bg-white'
              }`}
            >
              <Cpu size={14} strokeWidth={1.9} />
              <span>Models</span>
            </button>
            <button
              type="button"
              aria-label="Open settings"
              title="Local Model Server & Settings"
              onClick={() => c.setDrawer(c.drawer === 'models' ? 'none' : 'models')}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <Settings size={15} strokeWidth={1.7} />
            </button>
          </div>
        </aside>
      )}

      {/* Inset Rounded Main Canvas */}
      <div className={`flex min-w-0 flex-1 p-2 ${sidebarOpen ? 'pl-0' : ''}`}>
        <main className="relative flex h-full w-full flex-col overflow-hidden rounded-[12px] border border-white/[0.09] bg-[#111111]">
          {/* Subtle quiet ambient background */}
          <DotBackground className="pointer-events-none opacity-[0.22]" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 65% 45% at 50% 28%, rgba(255,255,255,0.03), transparent 72%)',
            }}
          />

          {/* Top Bar inside inset panel */}
          <header
            className={`relative z-10 flex h-11 shrink-0 items-center justify-between px-3 ${
              hasActiveTask ? 'border-b border-white/[0.07] bg-[#111111]/85 backdrop-blur-sm' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  title="Show sidebar (Ctrl+B)"
                  aria-label="Show sidebar"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
                >
                  <PanelLeft size={16} strokeWidth={1.7} />
                </button>
              )}

              {hasActiveTask && (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[13px] font-medium text-[#ededed]">
                    {c.taskTitle || 'Session'}
                  </span>
                  {isRunning && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] text-[#d4d4d4]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4cc38a]" />
                      Running
                    </span>
                  )}
                  {!isRunning &&
                    ((c.usage.inputTokens ?? 0) > 0 || (c.usage.outputTokens ?? 0) > 0) && (
                      <span className="hidden font-mono text-[11px] text-[#7c7c82] sm:inline">
                        ↑{c.usage.inputTokens ?? 0} ↓{c.usage.outputTokens ?? 0}
                      </span>
                    )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasActiveTask && isRunning && (
                <button
                  type="button"
                  onClick={c.stopRun}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] bg-[#e5484d]/15 px-2.5 text-[11px] font-medium text-[#fca5a5] hover:bg-[#e5484d]/25"
                >
                  <Square size={10} fill="currentColor" />
                  <span>Stop</span>
                </button>
              )}

              <div
                role="tablist"
                aria-label="Workspace view switcher"
                className="inline-flex items-center rounded-[8px] border border-white/[0.08] bg-[#181818] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected="true"
                  onClick={() => c.setDrawer('none')}
                  className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[6px] bg-white/[0.1] px-2.5 font-medium text-[#ededed]"
                >
                  <Sparkles size={11} />
                  <span>Agent</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected="false"
                  onClick={() => c.switchToIde('editor')}
                  title="Open BrexCode IDE Window"
                  className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 text-[#a3a3a3] transition-colors hover:text-[#ededed]"
                >
                  <Code2 size={11} />
                  <span>IDE</span>
                </button>
              </div>
            </div>
          </header>

          {/* Launcher Empty State or Active Thread */}
          {!hasActiveTask ? (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-8">
              <div className="flex w-full max-w-[50rem] flex-col items-center">
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-[10px] border border-white/[0.12] bg-[#181818] text-[18px] font-semibold leading-none text-[#a3a3a3]">
                  乙
                </div>

                <h1 className="mb-2.5 max-w-full text-center text-[24px] font-medium tracking-[-0.02em] text-[#ededed]">
                  {c.workspaceName
                    ? `What should we work on in ${c.workspaceName}?`
                    : 'What should we work on?'}
                </h1>

                <div className="mb-5 flex items-center justify-center gap-1 text-[13px]">
                  <span className="text-[#8a8a8e]">Workspace</span>
                  <button
                    type="button"
                    onClick={c.openWorkspaceFolder}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[#d4d4d4] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
                  >
                    <Folder size={13} className="text-[#a3a3a3]" />
                    <span className="max-w-[260px] truncate">
                      {c.workspaceName || 'Select workspace'}
                    </span>
                    <ChevronDown size={12} className="opacity-60" />
                  </button>
                </div>

                <PromptComposer
                  variant="studio"
                  mode={c.mode}
                  onModeChange={c.setMode}
                  models={c.models}
                  selectedModelId={c.selectedModelId}
                  localOnlyMode={c.localOnlyMode}
                  onSelectModel={c.setSelectedModelId}
                  prompt={c.prompt}
                  onPromptChange={c.setPrompt}
                  onSubmit={c.submitPrompt}
                  onStop={c.stopRun}
                  isRunning={isRunning}
                  activeFile={c.activeFile}
                  attachedFiles={c.attachedFiles}
                  onAttachedFilesChange={c.setAttachedFiles}
                  workspaceFiles={c.workspaceFiles}
                  showFilePicker={c.showFilePicker}
                  onOpenFilePicker={c.openFilePicker}
                  onCloseFilePicker={() => c.setShowFilePicker(false)}
                  onIndexWorkspace={c.indexWorkspace}
                  onRunSlashCommand={c.runSlashCommand}
                  autoApprove={c.autoApprove}
                  onChangeAutoApprove={c.setAutoApprove}
                  onOpenModels={() => c.setDrawer('models')}
                />

                <div className="mt-3 grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    {
                      id: 'terminal',
                      label: 'Terminal',
                      Icon: Terminal,
                      onClick: () => c.switchToIde('terminal'),
                    },
                    {
                      id: 'files',
                      label: 'Files',
                      Icon: FolderTree,
                      onClick: () => c.switchToIde('files'),
                    },
                    {
                      id: 'diff',
                      label: 'Git Diff',
                      Icon: GitBranch,
                      onClick: () => c.runSlashCommand('/diff'),
                    },
                    {
                      id: 'ide',
                      label: 'Open IDE',
                      Icon: Code2,
                      onClick: () => c.switchToIde('editor'),
                    },
                  ].map(({ id, label, Icon, onClick }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={onClick}
                      className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-[10px] bg-white/[0.06] px-3 text-left text-[13px] text-[#d4d4d4] transition-colors hover:bg-white/[0.09] hover:text-[#ededed]"
                    >
                      <Icon size={14} className="shrink-0 text-[#a3a3a3]" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
              <div className="mx-auto flex min-h-0 w-full max-w-[50rem] flex-1 flex-col">
                <ChatTimeline
                  timeline={c.timeline}
                  taskStatus={c.taskStatus}
                  activeModel={c.selectedModel}
                  localOnlyMode={c.localOnlyMode}
                  hasCredential={c.hasCredential}
                  activeFile={c.activeFile}
                  onQuickPrompt={(nextMode, starterPrompt) => {
                    void c.executeRun(starterPrompt, { overrideMode: nextMode });
                  }}
                  onOpenModels={() => c.setDrawer('models')}
                  onRetryLast={c.retryLast}
                  onPatchAction={(action, patch) => void c.handlePatchAction(action, patch)}
                  onApproveTool={c.approveToolCall}
                  onDenyTool={c.denyToolCall}
                />
              </div>

              <div className="mx-auto w-full max-w-[50rem] px-3 pt-1 pb-4">
                <PromptComposer
                  variant="studio"
                  mode={c.mode}
                  onModeChange={c.setMode}
                  models={c.models}
                  selectedModelId={c.selectedModelId}
                  localOnlyMode={c.localOnlyMode}
                  onSelectModel={c.setSelectedModelId}
                  prompt={c.prompt}
                  onPromptChange={c.setPrompt}
                  onSubmit={c.submitPrompt}
                  onStop={c.stopRun}
                  isRunning={isRunning}
                  activeFile={c.activeFile}
                  attachedFiles={c.attachedFiles}
                  onAttachedFilesChange={c.setAttachedFiles}
                  workspaceFiles={c.workspaceFiles}
                  showFilePicker={c.showFilePicker}
                  onOpenFilePicker={c.openFilePicker}
                  onCloseFilePicker={() => c.setShowFilePicker(false)}
                  onIndexWorkspace={c.indexWorkspace}
                  onRunSlashCommand={c.runSlashCommand}
                  autoApprove={c.autoApprove}
                  onChangeAutoApprove={c.setAutoApprove}
                  onOpenModels={() => c.setDrawer('models')}
                />
              </div>
            </div>
          )}

          {/* Local Model Server & Settings Modal */}
          {c.drawer === 'models' && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/65 p-5 backdrop-blur-sm">
              <div className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[16px] shadow-2xl">
                <SettingsCenterPanel
                  layout="wide"
                  initialSection="local_server"
                  models={c.models}
                  localOnlyMode={c.localOnlyMode}
                  credentialStatus={c.credentialStatus}
                  discoveredModels={c.discoveredModels}
                  testResult={c.testResult}
                  systemMetrics={c.systemMetrics}
                  runtime={c.localRuntime}
                  autoApprove={c.autoApprove}
                  pickedGgufPath={c.pickedGgufPath}
                  onToggleLocalOnly={c.modelActions.toggleLocalOnly}
                  onRegisterModel={c.modelActions.registerModel}
                  onDeleteModel={c.modelActions.deleteModel}
                  onDiscoverModels={c.modelActions.discoverModels}
                  onTestModel={c.modelActions.testModel}
                  onSaveCredential={c.modelActions.saveCredential}
                  onUpdateRuntime={c.updateLocalRuntime}
                  onRefreshMetrics={c.refreshSystemMetrics}
                  onPickGgufFile={c.pickGgufFile}
                  onChangeAutoApprove={c.setAutoApprove}
                  onClose={() => c.setDrawer('none')}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Ctrl+K Command & File Search Palette */}
      <CommandSearchPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        workspaceFiles={c.workspaceFiles}
        onEnsureFiles={c.openFilePicker}
        onOpenIde={c.switchToIde}
        onOpenModels={() => c.setDrawer('models')}
        onRunSlashCommand={(cmd) => {
          void c.runSlashCommand(cmd);
        }}
        onNewSession={c.startNewTask}
      />
    </div>
  );
});
