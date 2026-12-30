import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  Copy,
  FileCode2,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type {
  ActiveFileContext,
  InteractionMode,
  ModelConfig,
  ProposedPatch,
} from '@brexcode/shared-types';
import {
  ApprovalPrompt,
  CommandLineSkeleton,
  MarkdownMessage,
  PatchCard,
  ToolStepRow,
  WelcomeCard,
  type TaskStatus,
  type TimelineItem,
} from '@brexcode/ui-components';

const MemoMarkdownMessage = React.memo(MarkdownMessage);
const MemoPatchCard = React.memo(PatchCard);
const MemoApprovalPrompt = React.memo(ApprovalPrompt);

export interface ChatTimelineProps {
  timeline: TimelineItem[];
  taskStatus: TaskStatus;
  activeModel?: ModelConfig;
  localOnlyMode: boolean;
  hasCredential: boolean;
  activeFile: ActiveFileContext | null;
  onQuickPrompt: (mode: InteractionMode, prompt: string) => void;
  onOpenModels: () => void;
  onRetryLast: () => void;
  onPatchAction: (action: 'apply' | 'rollback' | 'inspect', patch: ProposedPatch) => void;
  onApproveTool: (requestId: string) => void;
  onDenyTool: (requestId: string) => void;
}

const TimelineRow = React.memo(function TimelineRow({
  item,
  taskStatus,
  onRetryLast,
  onPatchAction,
  onApproveTool,
  onDenyTool,
}: {
  item: TimelineItem;
  taskStatus: TaskStatus;
  onRetryLast: () => void;
  onPatchAction: (action: 'apply' | 'rollback' | 'inspect', patch: ProposedPatch) => void;
  onApproveTool: (requestId: string) => void;
  onDenyTool: (requestId: string) => void;
}): React.JSX.Element | null {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = useCallback((id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1200);
  }, []);

  switch (item.kind) {
    case 'user':
      return (
        <div className="rounded-[10px] border border-[#ededed]/[0.08] bg-[#19191c] px-3 py-2.5 text-[13px] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
          <div className="mb-1 flex items-center justify-between text-[10px] font-medium uppercase tracking-wide text-[#85858b]">
            <span>Task</span>
            {item.attachedFiles && item.attachedFiles.length > 0 && (
              <span className="font-mono text-[#60a5fa]">
                {item.attachedFiles.length} file(s)
              </span>
            )}
          </div>
          <div className="whitespace-pre-wrap break-words leading-5">{item.text}</div>
          {item.attachedFiles && item.attachedFiles.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {item.attachedFiles.map((f) => (
                <span
                  key={f}
                  className="inline-flex max-w-full items-center gap-1 rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#a1a1a6]"
                >
                  <FileCode2 size={10} className="shrink-0 text-[#3b82f6]" />
                  <span className="truncate">{f}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      );

    case 'status':
      return taskStatus === 'running' ? (
        <CommandLineSkeleton prefix=">" text={item.detail} />
      ) : (
        <div className="flex items-center gap-1.5 px-1 py-0.5 font-mono text-[11px] text-[#85858b]">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4cc38a]" />
          <span className="truncate">{item.detail}</span>
        </div>
      );

    case 'tool':
      return <ToolStepRow toolCall={item.toolCall} result={item.result} />;

    case 'patch':
      return (
        <MemoPatchCard
          patch={item.patch}
          onApply={(p) => onPatchAction('apply', p)}
          onRollback={(p) => onPatchAction('rollback', p)}
          onInspectDiff={(p) => onPatchAction('inspect', p)}
        />
      );

    case 'approval':
      if (item.resolved) {
        return (
          <div
            className={`rounded-[8px] border px-2.5 py-1.5 font-mono text-[11px] ${
              item.resolved === 'approved'
                ? 'border-[#4cc38a]/30 bg-[#4cc38a]/10 text-[#4cc38a]'
                : 'border-[#ededed]/10 bg-[#19191c] text-[#85858b]'
            }`}
          >
            {item.resolved === 'approved' ? 'Approved: ' : 'Denied: '}
            {item.summary}
          </div>
        );
      }
      return (
        <MemoApprovalPrompt
          requestId={item.requestId}
          summary={item.summary}
          toolCall={item.toolCall}
          onApprove={onApproveTool}
          onDeny={onDenyTool}
        />
      );

    case 'assistant':
      return (
        <div className="group rounded-[10px] border border-[#ededed]/[0.06] bg-[#161618] px-3 py-2.5 text-[13px] text-[#ededed]">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-[#85858b]">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-medium text-[#a1a1a6]">BrexCode</span>
              {item.streaming && (
                <span className="inline-flex items-center gap-1 text-[#60a5fa]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#3b82f6]" />
                  <span>streaming</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Copy response"
                onClick={() => handleCopy(item.id, item.text)}
                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] text-[#85858b] transition-colors hover:bg-[#222226] hover:text-[#ededed]"
              >
                {copiedId === item.id ? (
                  <>
                    <Check size={11} className="text-[#4cc38a]" />
                    <span className="text-[#4cc38a]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={11} />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                aria-label="Retry prompt"
                title="Retry last prompt"
                onClick={onRetryLast}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#85858b] transition-colors hover:bg-[#222226] hover:text-[#ededed]"
              >
                <RotateCcw size={11} />
              </button>
            </div>
          </div>
          <MemoMarkdownMessage content={item.text} />
        </div>
      );

    case 'error':
      return (
        <div className="flex items-start gap-2 rounded-[8px] border border-[#e5484d]/30 bg-[#e5484d]/10 px-3 py-2 text-[12px] text-[#fca5a5]">
          <AlertCircle size={14} className="mt-0.5 shrink-0 text-[#e5484d]" />
          <span className="min-w-0 break-words">{item.message}</span>
        </div>
      );
  }
});

export const ChatTimeline = React.memo(function ChatTimeline({
  timeline,
  taskStatus,
  activeModel,
  localOnlyMode,
  hasCredential,
  activeFile,
  onQuickPrompt,
  onOpenModels,
  onRetryLast,
  onPatchAction,
  onApproveTool,
  onDenyTool,
}: ChatTimelineProps): React.JSX.Element {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef<boolean>(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom <= 64;
    pinnedRef.current = isNearBottom;
    setShowScrollBottom(distanceFromBottom > 96 && timeline.length > 0);
  }, [timeline.length]);

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    pinnedRef.current = true;
    setShowScrollBottom(false);
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (pinnedRef.current && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      setShowScrollBottom(false);
    }
  }, [timeline]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <main
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-2.5"
      >
        {timeline.length === 0 ? (
          <WelcomeCard
            activeModel={activeModel}
            localOnlyMode={localOnlyMode}
            hasCredential={hasCredential}
            activeFile={activeFile}
            onQuickPrompt={onQuickPrompt}
            onOpenModels={onOpenModels}
          />
        ) : (
          <div className="space-y-2.5 pb-2">
            {timeline.map((item) => (
              <TimelineRow
                key={item.id}
                item={item}
                taskStatus={taskStatus}
                onRetryLast={onRetryLast}
                onPatchAction={onPatchAction}
                onApproveTool={onApproveTool}
                onDenyTool={onDenyTool}
              />
            ))}
          </div>
        )}
      </main>

      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-2 right-3 z-20 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#ededed]/15 bg-[#19191c]/95 px-2.5 py-1 text-[11px] font-medium text-[#ededed] shadow-lg backdrop-blur hover:border-[#3b82f6]/50"
        >
          <ArrowDown size={11} />
          <span>Latest</span>
        </button>
      )}
    </div>
  );
});
