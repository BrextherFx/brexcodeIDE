import React, { useState } from 'react';
import type { ToolCallRequest, ToolCallResult } from '@brexcode/shared-types';
import {
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  FileDiff,
  FilePlus2,
  FileText,
  FlaskConical,
  FolderTree,
  GitBranch,
  Loader2,
  Plug,
  Search,
  ShieldAlert,
  Stethoscope,
  Terminal,
  X,
} from 'lucide-react';

export interface ToolStepRowProps {
  toolCall: ToolCallRequest;
  result?: ToolCallResult;
}

interface ToolPresentation {
  label: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  target: string;
}

function getToolPresentation(call: ToolCallRequest): ToolPresentation {
  const args = call.arguments ?? {};
  switch (call.name) {
    case 'read_file':
      return { label: 'Read', Icon: FileText, target: String(args.path ?? '') };
    case 'list_files':
      return { label: 'List', Icon: FolderTree, target: String(args.path ?? '.') };
    case 'search_code':
      return { label: 'Search', Icon: Search, target: String(args.query ?? '') };
    case 'find_symbol':
      return { label: 'Symbol', Icon: Braces, target: String(args.symbol ?? '') };
    case 'write_file':
      return { label: 'Write', Icon: FilePlus2, target: String(args.path ?? '') };
    case 'apply_patch':
      return { label: 'Edit', Icon: FileDiff, target: String(args.path ?? '') };
    case 'git_diff':
      return {
        label: 'Git diff',
        Icon: GitBranch,
        target: args.staged ? 'staged' : 'working tree',
      };
    case 'get_diagnostics':
      return {
        label: 'Diagnostics',
        Icon: Stethoscope,
        target: String(args.path ?? 'workspace'),
      };
    case 'run_tests':
      return {
        label: 'Tests',
        Icon: FlaskConical,
        target: String(args.command ?? 'pnpm test'),
      };
    case 'run_command':
      return { label: 'Command', Icon: Terminal, target: String(args.command ?? '') };
    default:
      return { label: call.name, Icon: Plug, target: '' };
  }
}

export const ToolStepRow = React.memo(function ToolStepRow({
  toolCall,
  result,
}: ToolStepRowProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const { label, Icon, target } = getToolPresentation(toolCall);
  const isPending = !result;
  const needsApproval = Boolean(result?.requiresApproval);
  const isOk = Boolean(result?.ok);

  return (
    <div className="rounded-[8px] border border-[#ededed]/[0.07] bg-[#161618] text-[12px]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-[#19191c]"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {expanded ? (
            <ChevronDown size={12} className="shrink-0 text-[#85858b]" />
          ) : (
            <ChevronRight size={12} className="shrink-0 text-[#85858b]" />
          )}
          <Icon size={13} className="shrink-0 text-[#3b82f6]" />
          <span className="shrink-0 font-medium text-[#ededed]">{label}</span>
          {target && (
            <span className="min-w-0 truncate font-mono text-[11px] text-[#a1a1a6]">
              {target}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
          {typeof result?.durationMs === 'number' && (
            <span className="text-[#85858b]">{result.durationMs}ms</span>
          )}
          {isPending ? (
            <Loader2 size={12} className="animate-spin text-[#3b82f6]" />
          ) : needsApproval ? (
            <ShieldAlert size={12} className="text-[#d99b26]" />
          ) : isOk ? (
            <Check size={12} className="text-[#4cc38a]" />
          ) : (
            <X size={12} className="text-[#e5484d]" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="space-y-1.5 border-t border-[#ededed]/[0.06] bg-[#111113] p-2 font-mono text-[11px]">
          <div>
            <div className="mb-0.5 text-[10px] uppercase tracking-wide text-[#85858b]">
              Arguments
            </div>
            <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-[6px] bg-[#161618] p-1.5 text-[#a1a1a6]">
              {JSON.stringify(toolCall.arguments ?? {}, null, 2)}
            </pre>
          </div>
          {result && (
            <div>
              <div className="mb-0.5 flex items-center justify-between text-[10px] uppercase tracking-wide text-[#85858b]">
                <span>Output</span>
                {result.truncated && <span className="text-[#d99b26]">truncated</span>}
              </div>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-[6px] bg-[#161618] p-1.5 text-[#ededed]">
                {result.output || '(no output)'}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
