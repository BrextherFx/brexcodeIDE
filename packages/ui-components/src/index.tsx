import React from 'react';
import type {
  InteractionMode,
  ModelConfig,
  ProposedPatch,
  ToolCallRequest,
} from '@brexcode/shared-types';

export interface ModeSwitcherProps {
  mode: InteractionMode;
  onChange: (mode: InteractionMode) => void;
}

const MODES: Array<{ id: InteractionMode; label: string; hint: string }> = [
  { id: 'ask', label: 'Ask', hint: 'Questions & explanations' },
  { id: 'edit', label: 'Edit', hint: 'Modify active file' },
  { id: 'agent', label: 'Agent', hint: 'Multi-file tasks & checks' },
];

export function ModeSwitcher({ mode, onChange }: ModeSwitcherProps): React.JSX.Element {
  return (
    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/90 p-0.5" role="tablist" aria-label="AI Mode">
      {MODES.map((m) => {
        const active = m.id === mode;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={m.hint}
            onClick={() => onChange(m.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              active
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ModelSelectorProps {
  models: ModelConfig[];
  selectedModelId: string;
  localOnlyMode: boolean;
  onSelect: (modelId: string) => void;
}

export function ModelSelector({
  models,
  selectedModelId,
  localOnlyMode,
  onSelect,
}: ModelSelectorProps): React.JSX.Element {
  return (
    <select
      aria-label="Model selector"
      value={selectedModelId}
      onChange={(e) => onSelect(e.target.value)}
      className="w-full rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
    >
      {models.map((m) => {
        const blocked = localOnlyMode && !m.isLocal;
        return (
          <option key={m.id} value={m.id} disabled={blocked || !m.enabled}>
            {m.isLocal ? '[Local]' : '[Cloud]'} {m.name} ({m.modelId})
          </option>
        );
      })}
    </select>
  );
}

export interface PatchCardProps {
  patch: ProposedPatch;
  onApply: (patch: ProposedPatch) => void;
  onInspectDiff: (patch: ProposedPatch) => void;
}

export function PatchCard({ patch, onApply, onInspectDiff }: PatchCardProps): React.JSX.Element {
  const badgeColor =
    patch.state === 'verified'
      ? 'bg-emerald-500/20 text-emerald-300'
      : patch.state === 'applied'
        ? 'bg-sky-500/20 text-sky-300'
        : 'bg-amber-500/20 text-amber-300';

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-slate-200">{patch.relativePath}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${badgeColor}`}>
          {patch.state}
        </span>
      </div>
      <pre className="mt-2 max-h-36 overflow-auto rounded bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-300">
        {patch.unifiedDiff}
      </pre>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onInspectDiff(patch)}
          className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
        >
          Inspect Diff
        </button>
        {patch.state === 'generated' && (
          <button
            type="button"
            onClick={() => onApply(patch)}
            className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
          >
            Apply Patch
          </button>
        )}
      </div>
    </div>
  );
}

export interface ApprovalPromptProps {
  requestId: string;
  summary: string;
  toolCall?: ToolCallRequest;
  onApprove: (requestId: string) => void;
  onDeny: (requestId: string) => void;
}

export function ApprovalPrompt({
  requestId,
  summary,
  toolCall,
  onApprove,
  onDeny,
}: ApprovalPromptProps): React.JSX.Element {
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-100">
      <div className="font-semibold text-amber-300">Permission Required</div>
      <p className="mt-1 text-amber-100/90">{summary}</p>
      {toolCall && (
        <pre className="mt-2 overflow-x-auto rounded bg-slate-950/80 p-2 font-mono text-[11px] text-slate-300">
          {toolCall.name}({JSON.stringify(toolCall.arguments)})
        </pre>
      )}
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => onApprove(requestId)}
          className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
        >
          Approve Once
        </button>
        <button
          type="button"
          onClick={() => onDeny(requestId)}
          className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
        >
          Deny
        </button>
      </div>
    </div>
  );
}
