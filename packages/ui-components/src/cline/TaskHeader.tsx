import React, { useState } from 'react';
import type { InteractionMode, TokenUsage } from '@brexcode/shared-types';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileDiff,
  Loader2,
  Plus,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import type { TaskStatus } from './types.js';

export interface TaskHeaderProps {
  taskTitle: string;
  taskStatus: TaskStatus;
  mode: InteractionMode;
  usage: TokenUsage;
  contextWindow: number;
  toolCount: number;
  patchCount: number;
  statusDetail?: string;
  onNewTask: () => void;
  onStop?: () => void;
}

function formatCompactTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  idle: {
    label: 'Ready',
    badgeClass: 'bg-[#222226] text-[#a1a1a6] border-[#ededed]/10',
    Icon: Cpu,
  },
  running: {
    label: 'Running',
    badgeClass: 'bg-[#3b82f6]/15 text-[#60a5fa] border-[#3b82f6]/30',
    Icon: Loader2,
  },
  awaiting_approval: {
    label: 'Approval',
    badgeClass: 'bg-[#d99b26]/15 text-[#f0b449] border-[#d99b26]/35',
    Icon: ShieldAlert,
  },
  completed: {
    label: 'Done',
    badgeClass: 'bg-[#4cc38a]/15 text-[#4cc38a] border-[#4cc38a]/30',
    Icon: CheckCircle2,
  },
  failed: {
    label: 'Error',
    badgeClass: 'bg-[#e5484d]/15 text-[#e5484d] border-[#e5484d]/30',
    Icon: XCircle,
  },
  cancelled: {
    label: 'Stopped',
    badgeClass: 'bg-[#222226] text-[#a1a1a6] border-[#ededed]/10',
    Icon: XCircle,
  },
};

export const TaskHeader = React.memo(function TaskHeader({
  taskTitle,
  taskStatus,
  mode,
  usage,
  contextWindow,
  toolCount,
  patchCount,
  statusDetail,
  onNewTask,
  onStop,
}: TaskHeaderProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const meta = STATUS_META[taskStatus];
  const StatusIcon = meta.Icon;

  const inputTokens = usage.inputTokens ?? 0;
  const outputTokens = usage.outputTokens ?? 0;
  const totalTokens = usage.totalTokens ?? inputTokens + outputTokens;
  const safeWindow = Math.max(1024, contextWindow || 32768);
  const contextPct = Math.min(100, Math.round((totalTokens / safeWindow) * 100));

  return (
    <section
      aria-label="Active task summary"
      className="border-b border-[#ededed]/[0.08] bg-[#161618] px-3 py-2"
    >
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          title={taskTitle}
        >
          {expanded ? (
            <ChevronDown size={13} className="shrink-0 text-[#85858b]" />
          ) : (
            <ChevronRight size={13} className="shrink-0 text-[#85858b]" />
          )}
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${meta.badgeClass}`}
          >
            <StatusIcon
              size={10}
              className={taskStatus === 'running' ? 'animate-spin' : undefined}
            />
            <span>{meta.label}</span>
          </span>
          <span className="min-w-0 truncate text-[12px] font-medium text-[#ededed]">
            {taskTitle}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {taskStatus === 'running' && onStop && (
            <button
              type="button"
              onClick={onStop}
              title="Stop current task"
              aria-label="Stop task"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border border-[#e5484d]/30 bg-[#e5484d]/15 text-[#e5484d] transition-colors hover:bg-[#e5484d]/25"
            >
              <Square size={10} fill="currentColor" />
            </button>
          )}
          <button
            type="button"
            onClick={onNewTask}
            title="Start new task"
            aria-label="New task"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] border border-[#ededed]/[0.08] bg-[#19191c] text-[#a1a1a6] transition-colors hover:bg-[#222226] hover:text-[#ededed]"
          >
            <Plus size={12} />
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] text-[#85858b] tabular-nums">
        <div className="flex items-center gap-2">
          <span className="rounded bg-[#222226] px-1.5 py-0.5 font-mono uppercase text-[#a1a1a6]">
            {mode}
          </span>
          {toolCount > 0 && (
            <span className="font-mono text-[#a1a1a6]">{toolCount} tools</span>
          )}
          {patchCount > 0 && (
            <span className="inline-flex items-center gap-0.5 font-mono text-[#4cc38a]">
              <FileDiff size={10} />
              {patchCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono">
          <span title="Prompt / Completion tokens">
            ↑{formatCompactTokens(inputTokens)} ↓{formatCompactTokens(outputTokens)}
          </span>
          <div
            className="h-1.5 w-10 overflow-hidden rounded-full bg-[#222226]"
            title={`Context ${totalTokens.toLocaleString()} / ${safeWindow.toLocaleString()} (${contextPct}%)`}
          >
            <div
              className={`h-full transition-all duration-200 ${
                contextPct > 80
                  ? 'bg-[#e5484d]'
                  : contextPct > 55
                    ? 'bg-[#d99b26]'
                    : 'bg-[#3b82f6]'
              }`}
              style={{ width: `${Math.max(totalTokens > 0 ? 6 : 0, contextPct)}%` }}
            />
          </div>
          <span>{formatCompactTokens(safeWindow)}</span>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 space-y-1.5 rounded-[8px] border border-[#ededed]/[0.06] bg-[#19191c] p-2 text-[11px]">
          <div className="whitespace-pre-wrap break-words text-[#ededed]">{taskTitle}</div>
          {statusDetail && (
            <div className="font-mono text-[10px] text-[#a1a1a6]">{statusDetail}</div>
          )}
        </div>
      )}
    </section>
  );
});
