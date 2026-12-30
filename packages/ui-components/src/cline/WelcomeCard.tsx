import React from 'react';
import type { ActiveFileContext, InteractionMode, ModelConfig } from '@brexcode/shared-types';
import { FileCode2, FlaskConical, GitBranch, Sparkles, Wrench } from 'lucide-react';

export interface WelcomeCardProps {
  activeModel?: ModelConfig;
  localOnlyMode: boolean;
  hasCredential: boolean;
  activeFile?: ActiveFileContext | null;
  onQuickPrompt: (mode: InteractionMode, prompt: string) => void;
  onOpenModels: () => void;
}

const STARTER_ACTIONS: Array<{
  title: string;
  subtitle: string;
  mode: InteractionMode;
  prompt: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  {
    title: 'Explain active file',
    subtitle: 'Architecture & flow',
    mode: 'ask',
    prompt: 'Explain the structure, responsibilities, and key edge cases in the active file.',
    Icon: Sparkles,
  },
  {
    title: 'Fix diagnostics',
    subtitle: 'Inspect & patch issues',
    mode: 'agent',
    prompt: 'Inspect current diagnostics and propose minimal fixes for any errors or warnings.',
    Icon: Wrench,
  },
  {
    title: 'Write unit tests',
    subtitle: 'Cover core edge cases',
    mode: 'agent',
    prompt: 'Add focused Vitest unit tests covering the active module and verify them.',
    Icon: FlaskConical,
  },
  {
    title: 'Review git diff',
    subtitle: 'Find bugs before commit',
    mode: 'ask',
    prompt: 'Review the current workspace git diff for regressions, bugs, and security issues.',
    Icon: GitBranch,
  },
];

export const WelcomeCard = React.memo(function WelcomeCard({
  activeModel,
  localOnlyMode,
  hasCredential,
  activeFile,
  onQuickPrompt,
  onOpenModels,
}: WelcomeCardProps): React.JSX.Element {
  return (
    <div className="space-y-3 py-2">
      <div className="rounded-[12px] border border-[#ededed]/[0.08] bg-[#161618] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#ededed]/15 bg-[#19191c] text-[15px] font-semibold tracking-tight text-[#ededed]">
            乙
          </div>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold tracking-tight text-[#ededed]">
              What should we build?
            </h2>
            <p className="text-[11px] leading-4 text-[#a1a1a6]">
              Repository context, multi-file edits, terminal &amp; diff review.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={onOpenModels}
            className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 py-0.5 transition-colors ${
              hasCredential
                ? 'border-[#ededed]/[0.08] bg-[#19191c] text-[#a1a1a6] hover:text-[#ededed]'
                : 'border-[#d99b26]/35 bg-[#d99b26]/10 text-[#f0b449]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                hasCredential ? 'bg-[#4cc38a]' : 'bg-[#d99b26]'
              }`}
            />
            <span className="truncate">
              {activeModel ? activeModel.name : 'Configure model'}
            </span>
            {localOnlyMode && (
              <span className="font-mono text-[10px] text-[#4cc38a]">· local</span>
            )}
          </button>

          {activeFile && (
            <span className="inline-flex max-w-full items-center gap-1 rounded-[6px] border border-[#3b82f6]/25 bg-[#3b82f6]/10 px-2 py-0.5 font-mono text-[10px] text-[#93c5fd]">
              <FileCode2 size={11} className="shrink-0" />
              <span className="truncate">{activeFile.relativePath}</span>
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="px-0.5 text-[10px] font-medium uppercase tracking-wider text-[#85858b]">
          Quick start
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {STARTER_ACTIONS.map(({ title, subtitle, mode, prompt, Icon }) => (
            <button
              key={title}
              type="button"
              onClick={() => onQuickPrompt(mode, prompt)}
              className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-[#ededed]/[0.06] bg-[#161618] px-2.5 py-2 text-left transition-colors hover:border-[#3b82f6]/35 hover:bg-[#19191c]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Icon
                  size={14}
                  className="shrink-0 text-[#85858b] transition-colors group-hover:text-[#3b82f6]"
                />
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-medium text-[#ededed]">
                    {title}
                  </div>
                  <div className="truncate text-[11px] text-[#85858b]">{subtitle}</div>
                </div>
              </div>
              <span className="shrink-0 rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#a1a1a6]">
                {mode}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 pt-0.5 text-[10px] text-[#85858b]">
        <span>
          <kbd className="rounded bg-[#19191c] px-1 py-0.5 font-mono text-[#a1a1a6]">@</kbd>{' '}
          attach file
        </span>
        <span>·</span>
        <span>
          <kbd className="rounded bg-[#19191c] px-1 py-0.5 font-mono text-[#a1a1a6]">/</kbd>{' '}
          commands
        </span>
        <span>·</span>
        <span>
          <kbd className="rounded bg-[#19191c] px-1 py-0.5 font-mono text-[#a1a1a6]">Ctrl+L</kbd>{' '}
          focus
        </span>
      </div>
    </div>
  );
});
