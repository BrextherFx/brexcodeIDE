import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Code2,
  DatabaseZap,
  FileCode2,
  FolderOpen,
  GitBranch,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  AutoApproveBar,
  BackgroundBeams,
  CommandLineSkeleton,
  DotBackground,
  HoverBorderGradientButton,
  SearchClearInput,
  SearchSkeletonRows,
  SettingsCenterPanel,
  Spotlight,
  TaskHeader,
} from '@brexcode/ui-components';
import type { useBrexcodeController } from '../hooks/useBrexcodeController.js';
import { ChatTimeline } from './ChatTimeline.js';
import { CommandSearchPalette } from './CommandSearchPalette.js';
import { PromptComposer } from './PromptComposer.js';

export interface AgentStudioViewProps {
  controller: ReturnType<typeof useBrexcodeController>;
}

export const AgentStudioView = React.memo(function AgentStudioView({
  controller: c,
}: AgentStudioViewProps): React.JSX.Element {
  const [railOpen, setRailOpen] = useState(true);
  const [sessionFilter, setSessionFilter] = useState('');
  const [sessionFiltering, setSessionFiltering] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [isIndexingUi, setIsIndexingUi] = useState(false);

  const hasActiveTask = c.timeline.length > 0;
  const isRunning = c.taskStatus === 'running';
  const showCommandSkeleton =
    isIndexingUi ||
    c.statusDetail.toLowerCase().includes('index') ||
    c.statusDetail.toLowerCase().includes('scanning');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!sessionFilter.trim()) {
      setSessionFiltering(false);
      return undefined;
    }
    setSessionFiltering(true);
    const id = window.setTimeout(() => setSessionFiltering(false), 120);
    return () => window.clearTimeout(id);
  }, [sessionFilter]);

  const handleEnsureWorkspaceFiles = useCallback(() => {
    if (c.workspaceFiles.length === 0) {
      c.openFilePicker();
      c.setShowFilePicker(false);
    }
  }, [c]);

  const handleIndexWorkspace = useCallback(async () => {
    setIsIndexingUi(true);
    try {
      await c.indexWorkspace();
    } finally {
      window.setTimeout(() => setIsIndexingUi(false), 350);
    }
  }, [c]);

  const filteredConversations = useMemo(() => {
    const q = sessionFilter.trim().toLowerCase();
    if (!q) return c.conversations;
    return c.conversations.filter((conv) => conv.title.toLowerCase().includes(q));
  }, [c.conversations, sessionFilter]);

  return (
    <div className="flex h-screen overflow-hidden bg-[#0e0e11] text-[#ededed] antialiased">
      {/* Left Sessions & Workspace Navigation Rail */}
      {railOpen && (
        <aside className="relative z-20 flex w-[236px] shrink-0 flex-col border-r border-[#ededed]/[0.07] bg-[#131316]/95 backdrop-blur-md">
          <div className="flex h-12 items-center justify-between border-b border-[#ededed]/[0.06] px-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-[#ededed]/15 bg-[#19191c] text-[13px] font-semibold text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                乙
              </span>
              <span className="truncate text-[13px] font-semibold tracking-tight text-[#ededed]">
                BrexCode
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRailOpen(false)}
              title="Collapse sidebar"
              aria-label="Collapse sessions sidebar"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#8e8e95] transition-colors hover:bg-[#19191c] hover:text-[#ededed]"
            >
              <PanelLeftClose size={14} />
            </button>
          </div>

          <div className="space-y-2 px-2.5 pt-2.5">
            <button
              type="button"
              onClick={c.startNewTask}
              className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] border border-[#ededed]/[0.09] bg-[#19191c] px-2.5 py-2 text-[12px] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-[transform,border-color,background-color] duration-150 hover:border-[#3b82f6]/45 hover:bg-[#222226] active:scale-[0.985]"
            >
              <Plus size={14} className="text-[#3b82f6]" />
              <span>New session</span>
            </button>

            <SearchClearInput
              value={sessionFilter}
              onChange={setSessionFilter}
              placeholder="Search sessions..."
              aria-label="Search sessions"
              className="h-7 bg-[#0e0e11] text-[11px]"
            />

            <button
              type="button"
              onClick={() => void handleIndexWorkspace()}
              className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] text-[#a1a1a6] transition-colors hover:bg-[#19191c] hover:text-[#ededed]"
            >
              <DatabaseZap size={13} className="text-[#8e8e95]" />
              <span>Index codebase</span>
            </button>

            {showCommandSkeleton && (
              <CommandLineSkeleton prefix="$" text="Indexing symbols..." className="h-7 text-[10px]" />
            )}
          </div>

          <div className="mt-3 flex min-h-0 flex-1 flex-col px-2.5">
            <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-[#8e8e95]">
              <span>Sessions</span>
              <span className="font-mono tabular-nums">{filteredConversations.length}</span>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
              {sessionFiltering ? (
                <SearchSkeletonRows rows={3} compact label="Filtering sessions" />
              ) : filteredConversations.length === 0 ? (
                <div className="px-1.5 py-4 text-[11px] text-[#8e8e95]">
                  {sessionFilter.trim()
                    ? 'No matching sessions.'
                    : 'No sessions found in history.'}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const isActive = conv.id === c.activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center justify-between gap-1 rounded-[7px] px-2 py-1.5 text-[12px] transition-colors ${
                        isActive
                          ? 'bg-[#222226] text-[#ededed]'
                          : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void c.loadConversation(conv.id)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                        title={conv.title}
                      >
                        <div className="truncate font-medium">
                          {conv.title || 'Untitled session'}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#8e8e95]">
                          <span className="uppercase">{conv.mode}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete session ${conv.title}`}
                        onClick={() => void c.deleteConversation(conv.id)}
                        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#8e8e95] opacity-0 transition-opacity hover:bg-[#0e0e11] hover:text-[#e5484d] group-hover:opacity-100"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="border-t border-[#ededed]/[0.07] p-2.5">
            <button
              type="button"
              onClick={() => c.setDrawer(c.drawer === 'models' ? 'none' : 'models')}
              className="flex w-full cursor-pointer items-center justify-between rounded-[8px] px-2.5 py-2 text-[12px] text-[#a1a1a6] transition-colors hover:bg-[#19191c] hover:text-[#ededed]"
            >
              <span className="flex items-center gap-2">
                <Settings size={14} />
                <span>Settings</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-[10px] ${
                  c.localOnlyMode
                    ? 'text-[#4cc38a]'
                    : c.hasCredential
                      ? 'text-[#a1a1a6]'
                      : 'text-[#d99b26]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    c.hasCredential ? 'bg-[#4cc38a]' : 'bg-[#d99b26]'
                  }`}
                />
                {c.localOnlyMode ? 'Local' : c.hasCredential ? 'Ready' : 'Key needed'}
              </span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Agent Studio Canvas with Aceternity DotBackground + Spotlight + BackgroundBeams */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#0e0e11]">
        <DotBackground className={hasActiveTask || c.drawer === 'models' ? 'opacity-25' : 'opacity-80'} />
        {!hasActiveTask && c.drawer !== 'models' && (
          <>
            <Spotlight className="-left-24 -top-52 opacity-75" />
            <BackgroundBeams className="opacity-55" />
          </>
        )}

        {/* Top Header: Agent / IDE switcher + Command Search Bar + Models trigger */}
        <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#ededed]/[0.07] bg-[#111114]/80 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            {!railOpen && (
              <button
                type="button"
                onClick={() => setRailOpen(true)}
                title="Expand sessions sidebar"
                aria-label="Expand sessions sidebar"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#8e8e95] transition-colors hover:bg-[#19191c] hover:text-[#ededed]"
              >
                <PanelLeftOpen size={14} />
              </button>
            )}

            <div
              role="tablist"
              aria-label="Workspace view switcher"
              className="inline-flex rounded-[8px] border border-[#ededed]/[0.08] bg-[#0e0e11] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={true}
                onClick={() => c.setDrawer('none')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] bg-[#222226] px-2.5 py-1 text-[12px] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              >
                <Sparkles size={12} className="text-[#3b82f6]" />
                <span>Agent</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => c.switchToIde('editor')}
                title="Switch to full BrexCode IDE (Explorer, Editor, Terminal & AI Sidebar)"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium text-[#a1a1a6] transition-colors hover:text-[#ededed]"
              >
                <Code2 size={12} />
                <span>IDE</span>
              </button>
            </div>

            <button
              type="button"
              onClick={c.openWorkspaceFolder}
              title="Open or switch workspace folder"
              className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-[7px] border border-[#ededed]/[0.08] bg-[#161619]/90 px-2.5 py-1 text-[12px] text-[#a1a1a6] transition-colors hover:border-[#3b82f6]/40 hover:text-[#ededed]"
            >
              <FolderOpen size={13} className="shrink-0 text-[#3b82f6]" />
              <span className="truncate font-mono text-[11px]">
                {c.workspaceName || 'Select workspace'}
              </span>
            </button>
          </div>

          {/* Center Search & Command Line Trigger (transitions.dev shimmer when indexing) */}
          <div className="hidden max-w-md flex-1 items-center justify-center md:flex">
            {showCommandSkeleton ? (
              <CommandLineSkeleton
                prefix=">"
                text="Indexing workspace symbols..."
                className="w-full max-w-sm"
              />
            ) : (
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Search files or run command"
                className="flex h-8 w-full max-w-sm cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-[#ededed]/[0.08] bg-[#0e0e11]/90 px-2.5 text-[11px] text-[#8e8e95] transition-[border-color,color,background-color] duration-150 hover:border-[#ededed]/[0.16] hover:bg-[#151518] hover:text-[#c4c4ca]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Search size={12} className="shrink-0 text-[#8e8e95]" />
                  <span className="truncate">Search files, run /commands...</span>
                </span>
                <kbd className="shrink-0 rounded-[4px] border border-[#ededed]/10 bg-[#19191c] px-1.5 py-0.5 font-mono text-[10px] text-[#8e8e95]">
                  Ctrl+K
                </kbd>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => c.setDrawer(c.drawer === 'models' ? 'none' : 'models')}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border px-2.5 text-[11px] font-medium transition-colors ${
                c.drawer === 'models'
                  ? 'border-[#3b82f6]/45 bg-[#222226] text-[#ededed]'
                  : 'border-[#ededed]/[0.08] bg-[#161619]/90 text-[#c4c4ca] hover:border-[#ededed]/[0.16] hover:text-[#ededed]'
              }`}
            >
              <SlidersHorizontal size={12} />
              <span>Models</span>
            </button>
          </div>
        </header>

        {/* Studio Body */}
        {c.drawer === 'models' ? (
          <div className="relative z-10 flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-4xl">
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
        ) : !hasActiveTask ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-8">
            <div className="w-full max-w-[680px] space-y-5">
              {/* Restrained Hero Header (aiforui.dev / tasteskill.dev optical hierarchy) */}
              <div className="flex flex-col items-center text-center">
                <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#ededed]/15 bg-[#16161a]/95 text-[22px] font-semibold text-[#ededed] shadow-[0_8px_30px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]">
                  乙
                </div>
                <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#ededed]">
                  What should we build?
                </h1>
                <p className="mt-1.5 text-[13px] text-[#9c9ca4]">
                  Local-first autonomous agent for repository edits, terminal verification, and code review.
                </p>
                {c.activeFile && (
                  <button
                    type="button"
                    onClick={() => c.switchToIde('editor', c.activeFile?.relativePath)}
                    className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-[#3b82f6]/25 bg-[#3b82f6]/10 px-2.5 py-1 font-mono text-[11px] text-[#93c5fd] transition-colors hover:bg-[#3b82f6]/20"
                  >
                    <FileCode2 size={12} />
                    <span>{c.activeFile.relativePath}</span>
                  </button>
                )}
              </div>

              {!c.hasCredential && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#3b82f6]/30 bg-[#151822]/85 px-4 py-3 backdrop-blur-md">
                  <div>
                    <div className="text-[13px] font-medium text-[#ededed]">
                      Connect a model to start building
                    </div>
                    <div className="text-[11px] text-[#a1a1a6]">
                      Use LM Studio or Ollama locally, or store API keys securely in OS vault.
                    </div>
                  </div>
                  <HoverBorderGradientButton onClick={() => c.setDrawer('models')}>
                    Connect a model
                  </HoverBorderGradientButton>
                </div>
              )}

              {/* Concentric Frosted Prompt Surface (outer 16px = 14px + 2px ring) */}
              <div className="overflow-hidden rounded-[16px] border border-[#ededed]/[0.11] bg-[#161619]/92 backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)]">
                <PromptComposer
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
                  onIndexWorkspace={handleIndexWorkspace}
                  onRunSlashCommand={c.runSlashCommand}
                />
                <AutoApproveBar value={c.autoApprove} onChange={c.setAutoApprove} />
              </div>

              {/* Clean Studio-to-IDE Quick Actions */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => c.switchToIde('files')}
                  className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#ededed]/[0.08] bg-[#141417]/90 px-3 py-2 text-[12px] text-[#a1a1a6] backdrop-blur-md transition-[transform,border-color,background-color,color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#3b82f6]/40 hover:bg-[#19191d] hover:text-[#ededed] active:scale-[0.985]"
                >
                  <FileCode2 size={14} className="text-[#3b82f6]" />
                  <span>Files (IDE)</span>
                </button>
                <button
                  type="button"
                  onClick={() => c.switchToIde('terminal')}
                  className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#ededed]/[0.08] bg-[#141417]/90 px-3 py-2 text-[12px] text-[#a1a1a6] backdrop-blur-md transition-[transform,border-color,background-color,color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#4cc38a]/40 hover:bg-[#19191d] hover:text-[#ededed] active:scale-[0.985]"
                >
                  <Terminal size={14} className="text-[#4cc38a]" />
                  <span>Terminal</span>
                </button>
                <button
                  type="button"
                  onClick={() => c.runSlashCommand('/diff')}
                  className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#ededed]/[0.08] bg-[#141417]/90 px-3 py-2 text-[12px] text-[#a1a1a6] backdrop-blur-md transition-[transform,border-color,background-color,color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#d99b26]/40 hover:bg-[#19191d] hover:text-[#ededed] active:scale-[0.985]"
                >
                  <GitBranch size={14} className="text-[#d99b26]" />
                  <span>Git Diff</span>
                </button>
                <button
                  type="button"
                  onClick={() => c.switchToIde('editor')}
                  className="flex cursor-pointer items-center gap-2 rounded-[9px] border border-[#ededed]/[0.08] bg-[#141417]/90 px-3 py-2 text-[12px] text-[#a1a1a6] backdrop-blur-md transition-[transform,border-color,background-color,color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-[#ededed]/25 hover:bg-[#19191d] hover:text-[#ededed] active:scale-[0.985]"
                >
                  <Code2 size={14} className="text-[#c4c4ca]" />
                  <span>Open IDE</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center px-4 py-3">
            <div className="flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-hidden rounded-[12px] border border-[#ededed]/[0.09] bg-[#131316]/95 backdrop-blur-md shadow-[0_18px_60px_rgba(0,0,0,0.55)]">
              <TaskHeader
                taskTitle={c.taskTitle || 'Current session'}
                taskStatus={c.taskStatus}
                mode={c.mode}
                usage={c.usage}
                contextWindow={c.selectedModel?.contextWindow ?? 32768}
                toolCount={c.metrics.tools}
                patchCount={c.metrics.patches}
                statusDetail={c.statusDetail}
                onNewTask={c.startNewTask}
                onStop={c.stopRun}
              />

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

              <AutoApproveBar value={c.autoApprove} onChange={c.setAutoApprove} />

              <PromptComposer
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
                onIndexWorkspace={handleIndexWorkspace}
                onRunSlashCommand={c.runSlashCommand}
              />
            </div>
          </div>
        )}
      </div>

      <CommandSearchPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        workspaceFiles={c.workspaceFiles}
        onEnsureFiles={handleEnsureWorkspaceFiles}
        onOpenIde={(target, relPath) => c.switchToIde(target, relPath)}
        onOpenModels={() => c.setDrawer('models')}
        onRunSlashCommand={c.runSlashCommand}
        onNewSession={c.startNewTask}
      />
    </div>
  );
});
