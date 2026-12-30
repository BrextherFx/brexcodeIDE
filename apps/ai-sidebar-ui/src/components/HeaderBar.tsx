import React from 'react';
import { History, Maximize2, Plus, SlidersHorizontal } from 'lucide-react';
import type { TaskStatus } from '@brexcode/ui-components';
import type { DrawerView } from '../hooks/useBrexcodeController.js';

export interface HeaderBarProps {
  localOnlyMode: boolean;
  taskStatus: TaskStatus;
  hasCredential: boolean;
  hasActiveTask: boolean;
  drawer: DrawerView;
  onToggleDrawer: (target: DrawerView) => void;
  onNewTask: () => void;
  onOpenStudio: () => void;
}

export const HeaderBar = React.memo(function HeaderBar({
  localOnlyMode,
  taskStatus,
  hasCredential,
  hasActiveTask,
  drawer,
  onToggleDrawer,
  onNewTask,
  onOpenStudio,
}: HeaderBarProps): React.JSX.Element {
  const statusDotClass =
    taskStatus === 'running'
      ? 'animate-pulse bg-[#3b82f6]'
      : taskStatus === 'awaiting_approval'
        ? 'bg-[#d99b26]'
        : !hasCredential
          ? 'bg-[#d99b26]'
          : taskStatus === 'failed'
            ? 'bg-[#e5484d]'
            : 'bg-[#4cc38a]';

  return (
    <header className="flex h-10 shrink-0 items-center justify-between gap-1 border-b border-[#ededed]/[0.08] bg-[#161618] px-2.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[#ededed]/15 bg-[#19191c] text-[12px] font-semibold leading-none text-[#ededed]">
          乙
        </span>
        <span className="truncate text-[13px] font-semibold tracking-tight text-[#ededed]">
          BrexCode
        </span>
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass}`}
          title={hasCredential ? 'Provider ready' : 'Missing model API key'}
        />
        {localOnlyMode && (
          <span className="shrink-0 rounded bg-[#4cc38a]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#4cc38a]">
            Local
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {hasActiveTask && drawer !== 'none' && (
          <button
            type="button"
            onClick={onNewTask}
            title="New task"
            aria-label="New task"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] text-[#a1a1a6] transition-colors hover:bg-[#19191c] hover:text-[#ededed]"
          >
            <Plus size={14} strokeWidth={1.6} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleDrawer(drawer === 'history' ? 'none' : 'history')}
          aria-pressed={drawer === 'history'}
          aria-label="History"
          title="Task history"
          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-1.5 text-[11px] font-medium transition-colors ${
            drawer === 'history'
              ? 'bg-[#222226] text-[#ededed]'
              : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
          }`}
        >
          <History size={13} strokeWidth={1.6} />
          <span className="hidden min-[285px]:inline">History</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleDrawer(drawer === 'models' ? 'none' : 'models')}
          aria-pressed={drawer === 'models'}
          aria-label="Models"
          title="Model & credential settings"
          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-1.5 text-[11px] font-medium transition-colors ${
            drawer === 'models'
              ? 'bg-[#222226] text-[#ededed]'
              : 'text-[#a1a1a6] hover:bg-[#19191c] hover:text-[#ededed]'
          }`}
        >
          <SlidersHorizontal size={13} strokeWidth={1.6} />
          <span className="hidden min-[285px]:inline">Models</span>
        </button>
        <button
          type="button"
          onClick={onOpenStudio}
          aria-label="Open Agent Tab"
          title="Switch to Full-Window Agent Tab (Ctrl+Shift+L)"
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] border border-[#ededed]/[0.08] bg-[#19191c] px-1.5 text-[11px] font-medium text-[#a1a1a6] transition-colors hover:border-[#3b82f6]/40 hover:text-[#ededed]"
        >
          <Maximize2 size={12} strokeWidth={1.6} className="text-[#3b82f6]" />
          <span className="hidden min-[340px]:inline">Agent Tab</span>
        </button>
      </div>
    </header>
  );
});
