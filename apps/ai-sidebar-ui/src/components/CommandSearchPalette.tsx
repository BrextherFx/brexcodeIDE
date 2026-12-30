import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  DatabaseZap,
  FileCode2,
  GitBranch,
  Plus,
  Search,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CommandLineSkeleton,
  SearchClearInput,
  SearchSkeletonRows,
} from '@brexcode/ui-components';

interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  kind: 'command' | 'file';
  shortcut?: string;
  onSelect: () => void;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}

export interface CommandSearchPaletteProps {
  open: boolean;
  onClose: () => void;
  workspaceFiles: string[];
  onEnsureFiles: () => void;
  onOpenIde: (target: 'editor' | 'files' | 'terminal', relativePath?: string) => void;
  onOpenModels: () => void;
  onRunSlashCommand: (command: string) => void;
  onNewSession: () => void;
}

/**
 * Ctrl+K quick command & file search palette implementing transitions.dev skeleton
 * loading/filtering states and smooth dissolve clearing inside BrexCode Agents.
 */
export const CommandSearchPalette = React.memo(function CommandSearchPalette({
  open,
  onClose,
  workspaceFiles,
  onEnsureFiles,
  onOpenIde,
  onOpenModels,
  onRunSlashCommand,
  onNewSession,
}: CommandSearchPaletteProps): React.JSX.Element | null {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [filtering, setFiltering] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setActiveIndex(0);
    onEnsureFiles();
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onWinKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onWinKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onWinKey);
    };
  }, [open, onEnsureFiles, onClose]);

  useEffect(() => {
    if (!open || !query.trim()) {
      setFiltering(false);
      return undefined;
    }
    setFiltering(true);
    const id = window.setTimeout(() => setFiltering(false), 220);
    return () => window.clearTimeout(id);
  }, [open, query]);

  const items = useMemo<PaletteAction[]>(() => {
    const commands: PaletteAction[] = [
      {
        id: 'cmd-ide',
        label: 'Open BrexCode IDE Window',
        hint: 'Launch code editor beside Agents',
        shortcut: 'IDE',
        kind: 'command',
        Icon: Code2,
        onSelect: () => onOpenIde('editor'),
      },
      {
        id: 'cmd-terminal',
        label: 'Open Integrated Terminal',
        hint: 'Launch IDE focused on terminal',
        shortcut: '>_',
        kind: 'command',
        Icon: Terminal,
        onSelect: () => onOpenIde('terminal'),
      },
      {
        id: 'cmd-models',
        label: 'Local Model Server & Providers',
        hint: 'Configure LM Studio, Ollama, GGUF, cloud keys',
        kind: 'command',
        Icon: SlidersHorizontal,
        onSelect: onOpenModels,
      },
      {
        id: 'cmd-index',
        label: '/index — Index workspace',
        hint: 'Rebuild AST & FTS5 search index',
        kind: 'command',
        Icon: DatabaseZap,
        onSelect: () => onRunSlashCommand('/index'),
      },
      {
        id: 'cmd-diff',
        label: '/diff — Explain workspace git diff',
        hint: 'Inspect current repository changes',
        kind: 'command',
        Icon: GitBranch,
        onSelect: () => onRunSlashCommand('/diff'),
      },
      {
        id: 'cmd-review',
        label: '/review — AI code review',
        hint: 'Audit pending diff for bugs and security issues',
        kind: 'command',
        Icon: Search,
        onSelect: () => onRunSlashCommand('/review'),
      },
      {
        id: 'cmd-new',
        label: '/new — Start fresh session',
        hint: 'Clear current conversation context',
        kind: 'command',
        Icon: Plus,
        onSelect: onNewSession,
      },
    ];

    const q = query.trim().toLowerCase();
    const matchedCmds = q
      ? commands.filter(
          (c) =>
            c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
        )
      : commands;

    const matchedFiles: PaletteAction[] = (
      q
        ? workspaceFiles.filter((f) => f.toLowerCase().includes(q))
        : workspaceFiles
    )
      .slice(0, 8)
      .map((filePath) => ({
        id: `file-${filePath}`,
        label: filePath,
        hint: 'Open file in IDE window',
        kind: 'file',
        Icon: FileCode2,
        onSelect: () => onOpenIde('editor', filePath),
      }));

    return [...matchedCmds, ...matchedFiles].slice(0, 12);
  }, [query, workspaceFiles, onOpenIde, onOpenModels, onRunSlashCommand, onNewSession]);

  if (!open) return null;

  const showSkeleton = filtering || (workspaceFiles.length === 0 && query.trim().length > 0);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Command and file search"
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            } else if (e.key === 'ArrowDown' && items.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % items.length);
            } else if (e.key === 'ArrowUp' && items.length > 0) {
              e.preventDefault();
              setActiveIndex((i) => (i - 1 + items.length) % items.length);
            } else if (e.key === 'Enter' && items[activeIndex]) {
              e.preventDefault();
              items[activeIndex].onSelect();
              onClose();
            }
          }}
          className="w-full max-w-xl overflow-hidden rounded-[14px] border border-[#ededed]/[0.12] bg-[#141417]/95 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
        >
          <div className="border-b border-[#ededed]/[0.07] p-2.5">
            <SearchClearInput
              ref={inputRef}
              value={query}
              onChange={(v) => {
                setQuery(v);
                setActiveIndex(0);
              }}
              placeholder="Search workspace files or run a command..."
              shortcutHint="ESC"
              className="h-9 border-0 bg-[#0e0e11] text-[13px]"
            />
          </div>

          <div className="max-h-[340px] overflow-y-auto p-2">
            {showSkeleton ? (
              <div className="space-y-2">
                <CommandLineSkeleton
                  prefix=">"
                  text={filtering ? `Matching "${query}"...` : 'Indexing workspace files...'}
                />
                <SearchSkeletonRows rows={4} label="Searching commands and workspace files" />
              </div>
            ) : items.length === 0 ? (
              <div className="space-y-2 py-2">
                <div className="px-2 text-center text-[12px] text-[#8e8e95]">
                  No files or commands matched &ldquo;{query}&rdquo;
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                {items.map(({ id, label, hint, kind, shortcut, Icon, onSelect }, idx) => (
                  <button
                    key={id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onSelect();
                      onClose();
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left transition-colors ${
                      idx === activeIndex
                        ? 'bg-[#3b82f6]/15 text-[#ededed]'
                        : 'text-[#c4c4ca] hover:bg-[#19191d]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        size={14}
                        className={kind === 'file' ? 'shrink-0 text-[#4cc38a]' : 'shrink-0 text-[#3b82f6]'}
                      />
                      <span className="min-w-0">
                        <span
                          className={`block truncate text-[12px] font-medium ${
                            kind === 'file' ? 'font-mono text-[#ededed]' : 'text-[#ededed]'
                          }`}
                        >
                          {label}
                        </span>
                        <span className="block truncate text-[11px] text-[#8e8e95]">{hint}</span>
                      </span>
                    </span>
                    {shortcut && (
                      <kbd className="shrink-0 rounded-[5px] border border-[#ededed]/10 bg-[#19191c] px-1.5 py-0.5 font-mono text-[10px] text-[#a1a1a6]">
                        {shortcut}
                      </kbd>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
});
