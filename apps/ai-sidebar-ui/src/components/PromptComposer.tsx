import React, { useMemo, useState } from 'react';
import { AtSign, DatabaseZap, FileCode2, GitBranch, Plus, Search, Slash, Sparkles, X } from 'lucide-react';
import type { ActiveFileContext, InteractionMode, ModelConfig } from '@brexcode/shared-types';
import {
  CommandLineSkeleton,
  ModeSwitcher,
  ModelSelector,
  PlaceholdersAndVanishPrompt,
  SearchClearInput,
  SearchSkeletonRows,
  StatefulButton,
} from '@brexcode/ui-components';

const SLASH_COMMANDS = [
  { command: '/new', label: 'New task', hint: 'Clear timeline & start fresh', Icon: Plus },
  { command: '/index', label: 'Index codebase', hint: 'Refresh semantic & lexical index', Icon: DatabaseZap },
  { command: '/diff', label: 'Explain diff', hint: 'Summarize local git changes', Icon: GitBranch },
  { command: '/review', label: 'Code review', hint: 'Check diff for bugs & security', Icon: Search },
  { command: '/commit', label: 'Commit message', hint: 'Draft Conventional Commit', Icon: Sparkles },
] as const;

export interface PromptComposerProps {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  models: ModelConfig[];
  selectedModelId: string;
  localOnlyMode: boolean;
  onSelectModel: (id: string) => void;
  prompt: string;
  onPromptChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isRunning: boolean;
  activeFile: ActiveFileContext | null;
  attachedFiles: string[];
  onAttachedFilesChange: React.Dispatch<React.SetStateAction<string[]>>;
  workspaceFiles: string[];
  showFilePicker: boolean;
  onOpenFilePicker: () => void;
  onCloseFilePicker: () => void;
  onIndexWorkspace: () => Promise<void>;
  onRunSlashCommand: (cmd: string) => void;
}

export const PromptComposer = React.memo(function PromptComposer({
  mode,
  onModeChange,
  models,
  selectedModelId,
  localOnlyMode,
  onSelectModel,
  prompt,
  onPromptChange,
  onSubmit,
  onStop,
  isRunning,
  activeFile,
  attachedFiles,
  onAttachedFilesChange,
  workspaceFiles,
  showFilePicker,
  onOpenFilePicker,
  onCloseFilePicker,
  onIndexWorkspace,
  onRunSlashCommand,
}: PromptComposerProps): React.JSX.Element {
  const [fileQuery, setFileQuery] = useState('');
  const [activeMenuIndex, setActiveMenuIndex] = useState(0);

  const slashMatch = useMemo(() => {
    const trimmed = prompt.trimStart();
    if (!trimmed.startsWith('/') || trimmed.includes(' ')) return null;
    const q = trimmed.toLowerCase();
    const list = SLASH_COMMANDS.filter((c) => c.command.startsWith(q));
    return list.length > 0 ? list : null;
  }, [prompt]);

  const atMatch = useMemo(() => {
    const m = prompt.match(/(?:^|\s)@([^\s@]*)$/);
    return m ? m[1] ?? '' : null;
  }, [prompt]);

  const effectiveFileSearch = showFilePicker ? fileQuery : atMatch ?? '';

  const filteredFiles = useMemo(() => {
    const q = effectiveFileSearch.trim().toLowerCase();
    const pool = q
      ? workspaceFiles.filter((f) => f.toLowerCase().includes(q))
      : workspaceFiles;
    return pool.slice(0, 12);
  }, [effectiveFileSearch, workspaceFiles]);

  const attachFile = (relPath: string): void => {
    onAttachedFilesChange((prev) => (prev.includes(relPath) ? prev : [...prev, relPath]));
    if (atMatch !== null) {
      onPromptChange(prompt.replace(/(?:^|\s)@([^\s@]*)$/, ' ').trimStart());
    }
    onCloseFilePicker();
    setFileQuery('');
  };

  const handlePromptChange = (next: string): void => {
    onPromptChange(next);
    if (/(?:^|\s)@[^\s@]*$/.test(next) && workspaceFiles.length === 0) {
      onOpenFilePicker();
    }
    setActiveMenuIndex(0);
  };

  const handleKeyDownCapture = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (slashMatch && slashMatch.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveMenuIndex((i) => (i + 1) % slashMatch.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveMenuIndex((i) => (i - 1 + slashMatch.length) % slashMatch.length);
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const picked = slashMatch[activeMenuIndex] ?? slashMatch[0];
        if (picked) onRunSlashCommand(picked.command);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onPromptChange('');
      }
      return;
    }

    if ((showFilePicker || atMatch !== null) && filteredFiles.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveMenuIndex((i) => (i + 1) % filteredFiles.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveMenuIndex((i) => (i - 1 + filteredFiles.length) % filteredFiles.length);
      } else if (e.key === 'Enter' && !e.shiftKey && atMatch !== null) {
        e.preventDefault();
        e.stopPropagation();
        const picked = filteredFiles[activeMenuIndex] ?? filteredFiles[0];
        if (picked) attachFile(picked);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseFilePicker();
      }
    }
  };

  return (
    <div className="shrink-0 bg-[#161618] px-2.5 pb-2.5 pt-2" onKeyDownCapture={handleKeyDownCapture}>
      {/* Context & Attachment Bar */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => (showFilePicker ? onCloseFilePicker() : onOpenFilePicker())}
          title="Attach workspace file (@)"
          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] border border-[#ededed]/[0.08] bg-[#19191c] px-1.5 text-[11px] text-[#a1a1a6] transition-colors hover:border-[#3b82f6]/40 hover:text-[#ededed]"
        >
          <AtSign size={11} />
          <span>File</span>
        </button>

        <button
          type="button"
          onClick={() => onPromptChange(prompt.startsWith('/') ? '' : '/')}
          title="Quick slash commands (/)"
          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] border border-[#ededed]/[0.08] bg-[#19191c] px-1.5 text-[11px] text-[#a1a1a6] transition-colors hover:border-[#3b82f6]/40 hover:text-[#ededed]"
        >
          <Slash size={11} />
          <span>Cmd</span>
        </button>

        {activeFile && (
          <span
            className="inline-flex max-w-[140px] items-center gap-1 rounded-[5px] bg-[#3b82f6]/12 px-1.5 py-0.5 font-mono text-[10px] text-[#93c5fd]"
            title={`Active editor: ${activeFile.relativePath}`}
          >
            <FileCode2 size={10} className="shrink-0" />
            <span className="truncate">{activeFile.relativePath}</span>
          </span>
        )}

        {attachedFiles.map((file) => (
          <button
            key={file}
            type="button"
            onClick={() => onAttachedFilesChange((prev) => prev.filter((x) => x !== file))}
            className="inline-flex max-w-[130px] cursor-pointer items-center gap-1 rounded-[5px] border border-[#ededed]/10 bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#ededed] hover:border-[#e5484d]/40"
            title={`Remove ${file}`}
          >
            <span className="truncate">@{file}</span>
            <X size={10} className="shrink-0 text-[#85858b]" />
          </button>
        ))}
      </div>

      {/* Inline Slash Command Menu */}
      {slashMatch && (
        <div
          role="listbox"
          aria-label="Slash commands"
          className="mb-1.5 max-h-40 overflow-y-auto rounded-[8px] border border-[#ededed]/10 bg-[#19191c] p-1 shadow-lg"
        >
          {slashMatch.map(({ command, label, hint, Icon }, idx) => (
            <button
              key={command}
              type="button"
              onClick={() => onRunSlashCommand(command)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-left text-[11px] transition-colors ${
                idx === activeMenuIndex
                  ? 'bg-[#3b82f6]/15 text-[#ededed]'
                  : 'text-[#a1a1a6] hover:bg-[#222226] hover:text-[#ededed]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon size={12} className="shrink-0 text-[#3b82f6]" />
                <span className="font-mono font-medium text-[#ededed]">{command}</span>
                <span className="truncate text-[#85858b]">{label}</span>
              </span>
              <span className="hidden truncate text-[10px] text-[#85858b] min-[320px]:inline">
                {hint}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Workspace @file Picker Popover */}
      {(showFilePicker || atMatch !== null) && !slashMatch && (
        <div className="mb-1.5 rounded-[10px] border border-[#ededed]/10 bg-[#19191c] p-1.5 shadow-lg">
          {showFilePicker && (
            <div className="mb-1.5 flex items-center gap-1">
              <SearchClearInput
                value={fileQuery}
                onChange={(val) => {
                  setFileQuery(val);
                  setActiveMenuIndex(0);
                }}
                placeholder="Filter workspace files..."
                containerClassName="flex-1 min-w-0"
                className="h-7 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={onCloseFilePicker}
                aria-label="Close file picker"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#8e8e95] hover:bg-[#222226] hover:text-[#ededed]"
              >
                <X size={12} />
              </button>
            </div>
          )}
          <div className="max-h-36 space-y-0.5 overflow-y-auto">
            {filteredFiles.length === 0 ? (
              workspaceFiles.length === 0 ? (
                <div className="space-y-1">
                  <CommandLineSkeleton prefix="@" text="Scanning workspace files..." className="h-7 text-[10px]" />
                  <SearchSkeletonRows rows={3} compact label="Loading workspace files" />
                </div>
              ) : (
                <div className="px-2 py-1.5 text-[11px] text-[#8e8e95]">No matching files</div>
              )
            ) : (
              filteredFiles.map((file, idx) => (
                <button
                  key={file}
                  type="button"
                  onClick={() => attachFile(file)}
                  className={`block w-full cursor-pointer truncate rounded-[5px] px-2 py-1 text-left font-mono text-[11px] transition-colors ${
                    idx === activeMenuIndex
                      ? 'bg-[#3b82f6]/15 text-[#ededed]'
                      : 'text-[#a1a1a6] hover:bg-[#222226] hover:text-[#ededed]'
                  }`}
                >
                  {file}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Aceternity Vanish Prompt */}
      <PlaceholdersAndVanishPrompt
        value={prompt}
        onChange={handlePromptChange}
        onSubmit={onSubmit}
        onStop={onStop}
        isRunning={isRunning}
        placeholders={[
          'Plan, edit, or run commands...',
          'Use @file to attach code context...',
          'Type / for index, diff, review...',
        ]}
        actionButton={
          <StatefulButton
            title="Re-index codebase"
            onClick={onIndexWorkspace}
            className="h-7 px-2 text-[11px]"
          >
            Re-index
          </StatefulButton>
        }
      />

      {/* Cline-style compact bottom Mode + Model Bar */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
        <ModeSwitcher mode={mode} onChange={onModeChange} />
        <div className="min-w-0 flex-1 basis-[110px]">
          <ModelSelector
            models={models}
            selectedModelId={selectedModelId}
            localOnlyMode={localOnlyMode}
            onSelect={onSelectModel}
          />
        </div>
      </div>
    </div>
  );
});
