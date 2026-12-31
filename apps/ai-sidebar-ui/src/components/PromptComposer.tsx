import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Cpu,
  DatabaseZap,
  FileCode2,
  Hand,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  ShieldCheck,
  Slash,
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ActiveFileContext,
  AutoApproveConfig,
  InteractionMode,
  ModelConfig,
} from '@brexcode/shared-types';

export interface PromptComposerProps {
  variant?: 'sidebar' | 'studio';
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
  onAttachedFilesChange: (files: string[]) => void;
  workspaceFiles: string[];
  showFilePicker: boolean;
  onOpenFilePicker: () => void;
  onCloseFilePicker: () => void;
  onIndexWorkspace: () => void;
  onRunSlashCommand?: (command: string) => void;
  autoApprove?: AutoApproveConfig;
  onChangeAutoApprove?: (next: AutoApproveConfig) => void;
  onOpenModels?: () => void;
}

const MODES: { id: InteractionMode; label: string; hint: string }[] = [
  { id: 'ask', label: 'Ask', hint: 'Questions & codebase answers' },
  { id: 'edit', label: 'Edit', hint: 'Targeted code modifications' },
  { id: 'agent', label: 'Agent', hint: 'Autonomous tools, files & tests' },
];

const SLASH_COMMANDS: { cmd: string; label: string }[] = [
  { cmd: '/index', label: 'Rebuild semantic & AST workspace index' },
  { cmd: '/diff', label: 'Explain current git diff' },
  { cmd: '/review', label: 'Run AI code review on workspace changes' },
  { cmd: '/new', label: 'Start fresh task session' },
  { cmd: '/models', label: 'Open Model & Credential settings' },
];

const LOCAL_PROVIDERS = new Set(['lmstudio', 'ollama', 'openai-compatible']);

type StudioMenuKind = 'none' | 'plus' | 'mode' | 'model' | 'approval';

export const PromptComposer = React.memo(function PromptComposer({
  variant = 'sidebar',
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
  autoApprove,
  onChangeAutoApprove,
  onOpenModels,
}: PromptComposerProps): React.JSX.Element {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [mentionFilter, setMentionFilter] = useState('');
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [openMenu, setOpenMenu] = useState<StudioMenuKind>('none');

  const visibleModels = useMemo(() => {
    const filtered = localOnlyMode
      ? models.filter((m) => LOCAL_PROVIDERS.has(m.provider))
      : models;
    return filtered.length > 0 ? filtered : models;
  }, [models, localOnlyMode]);

  const selectedModel = useMemo(
    () => visibleModels.find((m) => m.id === selectedModelId) ?? visibleModels[0],
    [visibleModels, selectedModelId]
  );

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [prompt]);

  useEffect(() => {
    if (openMenu === 'none') return undefined;
    const onMouseDown = (ev: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [openMenu]);

  const handleTextChange = (value: string): void => {
    onPromptChange(value);
    const mentionMatch = /(?:^|\s)@([^\s]*)$/.exec(value);
    if (mentionMatch) {
      setMentionFilter(mentionMatch[1] ?? '');
      if (!showFilePicker) onOpenFilePicker();
      setShowSlashMenu(false);
      return;
    }
    if (value.startsWith('/')) {
      setShowSlashMenu(true);
      if (showFilePicker) onCloseFilePicker();
      return;
    }
    setShowSlashMenu(false);
    if (showFilePicker && !value.includes('@')) {
      setMentionFilter('');
    }
  };

  const attachFile = (relPath: string): void => {
    if (!attachedFiles.includes(relPath)) {
      onAttachedFilesChange([...attachedFiles, relPath]);
    }
    const updated = prompt.replace(/(?:^|\s)@[^\s]*$/, (m) => (m.startsWith(' ') ? ' ' : ''));
    if (updated !== prompt) onPromptChange(updated);
    setMentionFilter('');
    onCloseFilePicker();
    textareaRef.current?.focus();
  };

  const filteredFiles = useMemo(() => {
    const q = mentionFilter.trim().toLowerCase();
    const list = q
      ? workspaceFiles.filter((f) => f.toLowerCase().includes(q))
      : workspaceFiles;
    return list.slice(0, 12);
  }, [workspaceFiles, mentionFilter]);

  const modeLabel = MODES.find((m) => m.id === mode)?.label ?? 'Agent';

  if (variant === 'studio') {
    const canSend = prompt.trim().length > 0;
    const toggleMenu = (target: StudioMenuKind): void => {
      setOpenMenu((prev) => (prev === target ? 'none' : target));
    };

    const setManualOrAuto = (enabled: boolean): void => {
      if (!autoApprove || !onChangeAutoApprove) return;
      onChangeAutoApprove({
        ...autoApprove,
        enabled,
        readFiles: enabled ? true : autoApprove.readFiles,
        editFiles: enabled,
        executeSafeCommands: enabled,
        useMcp: enabled,
      });
      setOpenMenu('none');
    };

    return (
      <div ref={rootRef} className="relative w-full">
        {showFilePicker && (
          <div className="mb-2 max-h-48 overflow-y-auto rounded-[12px] border border-white/[0.1] bg-[#222222] p-1.5 shadow-2xl">
            <div className="mb-1 flex items-center justify-between px-2 py-0.5 text-[11px] text-[#8a8a8e]">
              <span>Workspace files {mentionFilter ? `matching "${mentionFilter}"` : ''}</span>
              <button
                type="button"
                onClick={onCloseFilePicker}
                className="cursor-pointer rounded p-0.5 text-[#a3a3a3] hover:bg-white/[0.08] hover:text-[#ededed]"
              >
                <X size={12} />
              </button>
            </div>
            {filteredFiles.length === 0 ? (
              <div className="px-2 py-2 text-[12px] text-[#8a8a8e]">No indexed files matched.</div>
            ) : (
              filteredFiles.map((file) => (
                <button
                  key={file}
                  type="button"
                  onClick={() => attachFile(file)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2 py-1.5 text-left font-mono text-[12px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
                >
                  <FileCode2 size={12} className="shrink-0 text-[#a3a3a3]" />
                  <span className="truncate">{file}</span>
                </button>
              ))
            )}
          </div>
        )}

        {showSlashMenu && (
          <div className="mb-2 rounded-[12px] border border-white/[0.1] bg-[#222222] p-1.5 shadow-2xl">
            {SLASH_COMMANDS.filter((item) =>
              item.cmd.startsWith(prompt.trim().toLowerCase())
            ).map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => {
                  setShowSlashMenu(false);
                  if (onRunSlashCommand) {
                    onRunSlashCommand(item.cmd);
                  } else {
                    onPromptChange(`${item.cmd} `);
                  }
                  textareaRef.current?.focus();
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
              >
                <span className="font-mono font-medium text-[#ededed]">{item.cmd}</span>
                <span className="truncate text-[#8a8a8e]">{item.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="rounded-[16px] border border-white/[0.1] bg-[#1f1f1f] px-3 pt-2.5 pb-2 shadow-[0_8px_32px_rgba(0,0,0,0.35)] transition-colors focus-within:border-white/[0.2]">
          {attachedFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachedFiles.map((file) => (
                <span
                  key={file}
                  className="inline-flex max-w-[240px] items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-[#2b2b2b] px-2 py-0.5 font-mono text-[11px] text-[#d4d4d4]"
                >
                  <FileCode2 size={11} className="shrink-0 text-[#a3a3a3]" />
                  <span className="truncate">{file}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file}`}
                    onClick={() =>
                      onAttachedFilesChange(attachedFiles.filter((f) => f !== file))
                    }
                    className="cursor-pointer text-[#8a8a8e] hover:text-[#ededed]"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={prompt}
            rows={2}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && e.shiftKey) {
                e.preventDefault();
                const idx = MODES.findIndex((m) => m.id === mode);
                const next = MODES[(idx + 1) % MODES.length];
                if (next) onModeChange(next.id);
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!isRunning && prompt.trim().length > 0) {
                  setShowSlashMenu(false);
                  onSubmit();
                }
              } else if (e.key === 'Escape') {
                setShowSlashMenu(false);
                setOpenMenu('none');
                onCloseFilePicker();
              }
            }}
            placeholder="Send a message, @ to mention files, or / for commands..."
            className="max-h-[180px] min-h-[48px] w-full resize-none bg-transparent px-1 py-0.5 text-[14px] leading-[1.5] text-[#ededed] placeholder-[#7c7c82] focus:outline-none"
          />

          <div className="relative mt-2 flex items-center justify-between gap-2">
            {/* Left controls: + menu, Mode picker, Model picker */}
            <div className="flex min-w-0 items-center gap-1">
              {/* + Attach / Command menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Add context or action"
                  onClick={() => toggleMenu('plus')}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-[#b4b4b8] transition-colors hover:bg-white/[0.09] hover:text-[#ededed]"
                >
                  <Plus size={14} strokeWidth={1.9} />
                </button>
                {openMenu === 'plus' && (
                  <div className="absolute bottom-9 left-0 z-40 w-52 rounded-[10px] border border-white/[0.1] bg-[#242424] p-1 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu('none');
                        onOpenFilePicker();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
                    >
                      <Paperclip size={13} className="text-[#a3a3a3]" />
                      <span>Attach workspace file</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu('none');
                        onPromptChange('/');
                        setShowSlashMenu(true);
                        textareaRef.current?.focus();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
                    >
                      <Slash size={13} className="text-[#a3a3a3]" />
                      <span>Slash command</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu('none');
                        onIndexWorkspace();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
                    >
                      <DatabaseZap size={13} className="text-[#a3a3a3]" />
                      <span>Re-index workspace</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mode picker */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Interaction mode"
                  onClick={() => toggleMenu('mode')}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2 text-[12px] font-medium text-[#d4d4d4] transition-colors hover:bg-white/[0.07] hover:text-[#ededed]"
                >
                  {mode === 'ask' ? (
                    <MessageSquare size={12} className="text-[#a3a3a3]" />
                  ) : mode === 'edit' ? (
                    <Pencil size={12} className="text-[#a3a3a3]" />
                  ) : (
                    <Wrench size={12} className="text-[#a3a3a3]" />
                  )}
                  <span>{modeLabel}</span>
                  <ChevronDown size={11} className="text-[#8a8a8e]" />
                </button>
                {openMenu === 'mode' && (
                  <div className="absolute bottom-9 left-0 z-40 w-56 rounded-[10px] border border-white/[0.1] bg-[#242424] p-1 shadow-2xl">
                    {MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onModeChange(m.id);
                          setOpenMenu('none');
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left hover:bg-white/[0.07]"
                      >
                        <span>
                          <span className="block text-[12px] font-medium text-[#ededed]">
                            {m.label}
                          </span>
                          <span className="block text-[11px] text-[#8a8a8e]">{m.hint}</span>
                        </span>
                        {mode === m.id && <Check size={13} className="shrink-0 text-[#ededed]" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Model selector dropdown */}
              <div className="relative min-w-0">
                <button
                  type="button"
                  aria-label="Select model"
                  onClick={() => toggleMenu('model')}
                  className="inline-flex h-7 max-w-[230px] cursor-pointer items-center gap-1.5 rounded-[7px] px-2 text-[12px] text-[#d4d4d4] transition-colors hover:bg-white/[0.07] hover:text-[#ededed]"
                >
                  <Cpu size={12} className="shrink-0 text-[#a3a3a3]" />
                  <span className="truncate">{selectedModel?.name ?? 'Select model'}</span>
                  <ChevronDown size={11} className="shrink-0 text-[#8a8a8e]" />
                </button>
                {openMenu === 'model' && (
                  <div className="absolute bottom-9 left-0 z-40 w-72 rounded-[10px] border border-white/[0.1] bg-[#242424] p-1 shadow-2xl">
                    <div className="max-h-60 overflow-y-auto">
                      {visibleModels.map((m) => {
                        const isSelected = m.id === (selectedModel?.id ?? selectedModelId);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              onSelectModel(m.id);
                              setOpenMenu('none');
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left hover:bg-white/[0.07]"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[12px] font-medium text-[#ededed]">
                                {m.name}
                              </span>
                              <span className="block truncate text-[10px] text-[#8a8a8e]">
                                {m.provider} · {Math.round(m.contextWindow / 1024)}k ctx
                              </span>
                            </span>
                            {isSelected && <Check size={13} className="shrink-0 text-[#ededed]" />}
                          </button>
                        );
                      })}
                    </div>
                    {onOpenModels && (
                      <div className="mt-1 border-t border-white/[0.08] pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu('none');
                            onOpenModels();
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] text-[#a3a3a3] hover:bg-white/[0.07] hover:text-[#ededed]"
                        >
                          <Sparkles size={12} />
                          <span>Configure local server & keys...</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right controls: Manual/Auto approval dropdown + Circular Send */}
            <div className="flex shrink-0 items-center gap-1.5">
              {autoApprove && onChangeAutoApprove && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Approval policy"
                    onClick={() => toggleMenu('approval')}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2 text-[12px] text-[#b4b4b8] transition-colors hover:bg-white/[0.07] hover:text-[#ededed]"
                  >
                    {autoApprove.enabled ? (
                      <ShieldCheck size={12} className="text-[#4cc38a]" />
                    ) : (
                      <Hand size={12} className="text-[#a3a3a3]" />
                    )}
                    <span>{autoApprove.enabled ? 'Auto' : 'Manual'}</span>
                    <ChevronDown size={11} className="text-[#8a8a8e]" />
                  </button>
                  {openMenu === 'approval' && (
                    <div className="absolute right-0 bottom-9 z-40 w-60 rounded-[10px] border border-white/[0.1] bg-[#242424] p-1 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => setManualOrAuto(false)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left hover:bg-white/[0.07]"
                      >
                        <span>
                          <span className="block text-[12px] font-medium text-[#ededed]">
                            Manual
                          </span>
                          <span className="block text-[11px] text-[#8a8a8e]">
                            Ask before edits and commands
                          </span>
                        </span>
                        {!autoApprove.enabled && <Check size={13} className="text-[#ededed]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualOrAuto(true)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left hover:bg-white/[0.07]"
                      >
                        <span>
                          <span className="block text-[12px] font-medium text-[#ededed]">
                            Auto
                          </span>
                          <span className="block text-[11px] text-[#8a8a8e]">
                            Approve file edits & safe runs
                          </span>
                        </span>
                        {autoApprove.enabled && <Check size={13} className="text-[#4cc38a]" />}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {isRunning ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop"
                  title="Stop task"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#e5484d]/20 text-[#fca5a5] transition-colors hover:bg-[#e5484d]/30"
                >
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={() => {
                    setShowSlashMenu(false);
                    onSubmit();
                  }}
                  aria-label="Send"
                  title="Send prompt (Enter)"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                    canSend
                      ? 'cursor-pointer bg-[#ededed] text-[#111111] hover:bg-white'
                      : 'cursor-not-allowed bg-[#333333] text-[#7c7c82]'
                  }`}
                >
                  <ArrowUp size={15} strokeWidth={2.2} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // IDE sidebar variant (compact, preserves role="tab" & IDE buttons)
  const localModels = visibleModels.filter((m) => LOCAL_PROVIDERS.has(m.provider));
  const cloudModels = visibleModels.filter((m) => !LOCAL_PROVIDERS.has(m.provider));

  return (
    <div className="shrink-0 border-t border-white/[0.08] bg-[#161616] px-2.5 pb-2.5 pt-2">
      {showFilePicker && (
        <div className="mb-2 max-h-40 overflow-y-auto rounded-[8px] border border-white/[0.1] bg-[#1f1f1f] p-1 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-1.5 text-[10px] text-[#8a8a8e]">
            <span>Attach file {mentionFilter ? `("${mentionFilter}")` : ''}</span>
            <button
              type="button"
              onClick={onCloseFilePicker}
              className="cursor-pointer rounded px-1 text-[#a3a3a3] hover:bg-white/[0.07] hover:text-[#ededed]"
            >
              Close
            </button>
          </div>
          {filteredFiles.length === 0 ? (
            <div className="px-2 py-1.5 text-[11px] text-[#8a8a8e]">No indexed files matched.</div>
          ) : (
            filteredFiles.map((file) => (
              <button
                key={file}
                type="button"
                onClick={() => attachFile(file)}
                className="flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left font-mono text-[11px] text-[#d4d4d4] hover:bg-white/[0.07] hover:text-[#ededed]"
              >
                <FileCode2 size={11} className="shrink-0 text-[#a3a3a3]" />
                <span className="truncate">{file}</span>
              </button>
            ))
          )}
        </div>
      )}

      {showSlashMenu && (
        <div className="mb-2 rounded-[8px] border border-white/[0.1] bg-[#1f1f1f] p-1 shadow-xl">
          {SLASH_COMMANDS.filter((item) => item.cmd.startsWith(prompt.trim().toLowerCase())).map(
            (item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => {
                  setShowSlashMenu(false);
                  if (onRunSlashCommand) {
                    onRunSlashCommand(item.cmd);
                  } else {
                    onPromptChange(`${item.cmd} `);
                  }
                  textareaRef.current?.focus();
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] text-[#d4d4d4] hover:bg-white/[0.07]"
              >
                <span className="font-mono font-medium text-[#ededed]">{item.cmd}</span>
                <span className="truncate text-[#8a8a8e]">{item.label}</span>
              </button>
            )
          )}
        </div>
      )}

      {attachedFiles.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {attachedFiles.map((file) => (
            <span
              key={file}
              className="inline-flex max-w-full items-center gap-1 rounded-[5px] border border-white/[0.08] bg-[#1f1f1f] px-1.5 py-0.5 font-mono text-[10px] text-[#d4d4d4]"
            >
              <FileCode2 size={10} className="shrink-0 text-[#a3a3a3]" />
              <span className="truncate">{file}</span>
              <button
                type="button"
                aria-label={`Remove ${file}`}
                onClick={() => onAttachedFilesChange(attachedFiles.filter((f) => f !== file))}
                className="cursor-pointer text-[#8a8a8e] hover:text-[#ededed]"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div
          role="tablist"
          aria-label="Interaction mode"
          className="inline-flex shrink-0 items-center rounded-[7px] border border-white/[0.08] bg-[#111111] p-0.5"
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => onModeChange(m.id)}
              title={m.hint}
              className={`cursor-pointer rounded-[5px] px-2 py-0.5 text-[11px] font-medium transition-colors ${
                mode === m.id
                  ? 'bg-[#ededed] text-[#111111]'
                  : 'text-[#8a8a8e] hover:text-[#d4d4d4]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Select model"
          value={selectedModel?.id ?? selectedModelId}
          onChange={(e) => onSelectModel(e.target.value)}
          className="h-6 min-w-0 flex-1 cursor-pointer truncate rounded-[6px] border border-white/[0.08] bg-[#1f1f1f] px-1.5 text-[11px] text-[#d4d4d4] focus:border-white/[0.2] focus:outline-none"
        >
          {localModels.length > 0 && (
            <optgroup label="Local Models">
              {localModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.provider})
                </option>
              ))}
            </optgroup>
          )}
          {cloudModels.length > 0 && (
            <optgroup label="Cloud Models">
              {cloudModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.provider})
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      <div className="rounded-[12px] border border-white/[0.1] bg-[#1f1f1f] p-2 transition-colors focus-within:border-white/[0.2]">
        <textarea
          ref={textareaRef}
          value={prompt}
          rows={2}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && e.shiftKey) {
              e.preventDefault();
              const idx = MODES.findIndex((m) => m.id === mode);
              const next = MODES[(idx + 1) % MODES.length];
              if (next) onModeChange(next.id);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!isRunning && prompt.trim().length > 0) {
                setShowSlashMenu(false);
                onSubmit();
              }
            } else if (e.key === 'Escape') {
              setShowSlashMenu(false);
              onCloseFilePicker();
            }
          }}
          placeholder={
            activeFile
              ? `Ask or instruct (${activeFile.relativePath.split(/[\\/]/).pop()})...`
              : 'Send a message, @ to mention files, or / for commands...'
          }
          className="max-h-[160px] min-h-[42px] w-full resize-none bg-transparent text-[13px] leading-[1.45] text-[#ededed] placeholder-[#7c7c82] focus:outline-none"
        />

        <div className="mt-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenFilePicker}
              title="Attach workspace file (@)"
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <Paperclip size={11} />
              <span>@File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onPromptChange('/');
                setShowSlashMenu(true);
                textareaRef.current?.focus();
              }}
              title="Insert slash command (/)"
              className="inline-flex h-6 cursor-pointer items-center gap-0.5 rounded px-1.5 text-[11px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <Slash size={11} />
              <span>Cmd</span>
            </button>
            <button
              type="button"
              onClick={onIndexWorkspace}
              title="Rebuild codebase index"
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] text-[#a3a3a3] transition-colors hover:bg-white/[0.06] hover:text-[#ededed]"
            >
              <DatabaseZap size={11} />
              <span className="hidden min-[300px]:inline">Index</span>
            </button>
          </div>

          {isRunning ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#e5484d]/20 text-[#fca5a5] transition-colors hover:bg-[#e5484d]/30"
            >
              <Square size={11} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              disabled={prompt.trim().length === 0}
              onClick={() => {
                setShowSlashMenu(false);
                onSubmit();
              }}
              aria-label="Send"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                prompt.trim().length > 0
                  ? 'cursor-pointer bg-[#ededed] text-[#111111] hover:bg-white'
                  : 'cursor-not-allowed bg-[#333333] text-[#7c7c82]'
              }`}
            >
              <ArrowUp size={14} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
