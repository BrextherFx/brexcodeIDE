import React, { useState } from 'react';
import type { AutoApproveConfig } from '@brexcode/shared-types';
import { ChevronDown, ChevronUp, Shield, ShieldCheck } from 'lucide-react';

export interface AutoApproveBarProps {
  value: AutoApproveConfig;
  onChange: (next: AutoApproveConfig) => void;
}

export const AutoApproveBar = React.memo(function AutoApproveBar({
  value,
  onChange,
}: AutoApproveBarProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);

  const activeLabels: string[] = [];
  if (value.enabled) {
    if (value.readFiles) activeLabels.push('Read');
    if (value.editFiles) activeLabels.push('Edit');
    if (value.executeSafeCommands) activeLabels.push('Cmd');
    if (value.useMcp) activeLabels.push('MCP');
  }

  const toggleField = (key: keyof Omit<AutoApproveConfig, 'enabled'>): void => {
    if (!value.enabled) {
      onChange({
        ...value,
        enabled: true,
        [key]: true,
      });
      return;
    }
    onChange({
      ...value,
      enabled: true,
      [key]: !value[key],
    });
  };

  return (
    <div className="border-t border-[#ededed]/[0.07] bg-[#161618] text-[11px]">
      <div className="flex items-center justify-between gap-1.5 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-[#a1a1a6] transition-colors hover:text-[#ededed]"
        >
          {value.enabled ? (
            <ShieldCheck size={13} className="shrink-0 text-[#4cc38a]" />
          ) : (
            <Shield size={13} className="shrink-0 text-[#85858b]" />
          )}
          <span className="shrink-0 font-medium text-[#ededed]">Auto-approve:</span>
          <span className="min-w-0 truncate text-[#85858b]">
            {value.enabled
              ? activeLabels.length > 0
                ? activeLabels.join(', ')
                : 'Custom'
              : 'Ask on edits/cmds'}
          </span>
          {expanded ? (
            <ChevronDown size={12} className="shrink-0 text-[#85858b]" />
          ) : (
            <ChevronUp size={12} className="shrink-0 text-[#85858b]" />
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={value.enabled}
          aria-label="Toggle auto-approve"
          onClick={() => onChange({ ...value, enabled: !value.enabled })}
          className={`shrink-0 cursor-pointer rounded-[5px] border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
            value.enabled
              ? 'border-[#4cc38a]/40 bg-[#4cc38a]/15 text-[#4cc38a]'
              : 'border-[#ededed]/[0.08] bg-[#19191c] text-[#85858b] hover:text-[#ededed]'
          }`}
        >
          {value.enabled ? 'On' : 'Off'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-2 border-t border-[#ededed]/[0.06] bg-[#141416] px-3 py-2">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['readFiles', 'Read & search'],
                ['editFiles', 'Auto-apply edits'],
                ['executeSafeCommands', 'Safe commands'],
                ['useMcp', 'MCP tools'],
              ] as const
            ).map(([key, label]) => {
              const checked = value.enabled && value[key];
              return (
                <label
                  key={key}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 py-1 text-[11px] transition-colors ${
                    checked
                      ? 'border-[#3b82f6]/35 bg-[#3b82f6]/10 text-[#ededed]'
                      : 'border-[#ededed]/[0.06] bg-[#19191c] text-[#a1a1a6]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleField(key)}
                    className="h-3 w-3 accent-[#3b82f6]"
                  />
                  <span className="truncate">{label}</span>
                </label>
              );
            })}
          </div>
          <p className="text-[10px] leading-4 text-[#85858b]">
            Destructive commands, package installs, and secret files always require confirmation.
          </p>
        </div>
      )}
    </div>
  );
});
