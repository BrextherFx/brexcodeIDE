import React, { useCallback, useEffect, useRef, useState } from 'react';
import { clsx, type ClassValue } from 'clsx';
import { AnimatePresence, motion, useAnimate } from 'motion/react';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

type Direction = 'TOP' | 'LEFT' | 'BOTTOM' | 'RIGHT';

export interface HoverBorderGradientButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  containerClassName?: string;
  duration?: number;
  clockwise?: boolean;
}

/**
 * Adapted from Aceternity UI's HoverBorderGradient (`ui.aceternity.com/components/hover-border-gradient`),
 * tuned to BrexCode's restrained Graphite palette and 8px developer control geometry.
 */
export function HoverBorderGradientButton({
  children,
  containerClassName,
  className,
  duration = 1.4,
  clockwise = true,
  disabled,
  type = 'button',
  ...props
}: HoverBorderGradientButtonProps): React.JSX.Element {
  const [hovered, setHovered] = useState(false);
  const [direction, setDirection] = useState<Direction>('TOP');

  const rotateDirection = useCallback(
    (current: Direction): Direction => {
      const dirs: Direction[] = ['TOP', 'LEFT', 'BOTTOM', 'RIGHT'];
      const idx = dirs.indexOf(current);
      return dirs[clockwise ? (idx - 1 + dirs.length) % dirs.length : (idx + 1) % dirs.length]!;
    },
    [clockwise]
  );

  const movingMap: Record<Direction, string> = {
    TOP: 'radial-gradient(24% 55% at 50% 0%, rgba(237,237,237,0.45) 0%, rgba(237,237,237,0) 100%)',
    LEFT: 'radial-gradient(18% 45% at 0% 50%, rgba(237,237,237,0.45) 0%, rgba(237,237,237,0) 100%)',
    BOTTOM:
      'radial-gradient(24% 55% at 50% 100%, rgba(237,237,237,0.45) 0%, rgba(237,237,237,0) 100%)',
    RIGHT:
      'radial-gradient(18% 45% at 100% 50%, rgba(237,237,237,0.45) 0%, rgba(237,237,237,0) 100%)',
  };

  const highlight =
    'radial-gradient(80% 160% at 50% 50%, #3b82f6 0%, rgba(59, 130, 246, 0) 100%)';

  useEffect(() => {
    if (hovered || disabled) return undefined;
    const interval = setInterval(() => {
      setDirection((prev) => rotateDirection(prev));
    }, duration * 1000);
    return () => clearInterval(interval);
  }, [hovered, disabled, duration, rotateDirection]);

  return (
    <button
      type={type}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        'relative inline-flex h-8 cursor-pointer items-center justify-center overflow-hidden rounded-[8px] border border-[#ededed]/10 bg-[#19191c] p-px transition-[transform,opacity] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45',
        containerClassName
      )}
      {...props}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        initial={{ background: movingMap[direction] }}
        animate={{
          background: hovered ? [movingMap[direction], highlight] : movingMap[direction],
        }}
        transition={{ ease: [0.22, 1, 0.36, 1], duration }}
      />
      <span
        className={cn(
          'relative z-10 inline-flex h-full items-center justify-center gap-2 rounded-[7px] bg-[#222226] px-3 text-[13px] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors duration-150 hover:bg-[#2a2a2f]',
          className
        )}
      >
        {children}
      </span>
    </button>
  );
}

export interface StatefulButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
}

/**
 * Adapted from Aceternity UI's StatefulButton (`ui.aceternity.com/components/stateful-button`),
 * providing deterministic spinner-to-checkmark feedback for async IDE actions.
 */
export function StatefulButton({
  className,
  children,
  onClick,
  disabled,
  type = 'button',
  ...props
}: StatefulButtonProps): React.JSX.Element {
  const [scope, animate] = useAnimate();
  const [busy, setBusy] = useState(false);

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await animate('.bx-loader', { width: '14px', scale: 1, opacity: 1, display: 'inline-block' }, { duration: 0.16 });
      await onClick?.(event);
      await animate('.bx-loader', { width: '0px', scale: 0, opacity: 0, display: 'none' }, { duration: 0.14 });
      await animate('.bx-check', { width: '14px', scale: 1, opacity: 1, display: 'inline-block' }, { duration: 0.16 });
      await animate('.bx-check', { width: '0px', scale: 0, opacity: 0, display: 'none' }, { delay: 1.4, duration: 0.16 });
    } catch {
      await animate('.bx-loader', { width: '0px', scale: 0, opacity: 0, display: 'none' }, { duration: 0.12 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      ref={scope}
      type={type}
      disabled={disabled || busy}
      onClick={(e) => void handleClick(e)}
      className={cn(
        'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#ededed]/10 bg-[#222226] px-3 text-[12px] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-colors duration-150 hover:bg-[#2a2a2f] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <motion.svg
        className="bx-loader shrink-0 text-[#3b82f6]"
        style={{ width: 0, scale: 0, opacity: 0, display: 'none' }}
        animate={{ rotate: 360 }}
        transition={{ duration: 0.7, repeat: Infinity, ease: 'linear' }}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        width="14"
        height="14"
      >
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </motion.svg>
      <motion.svg
        className="bx-check shrink-0 text-[#4cc38a]"
        style={{ width: 0, scale: 0, opacity: 0, display: 'none' }}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        width="14"
        height="14"
      >
        <path d="M20 6 9 17l-5-5" />
      </motion.svg>
      <span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">{children}</span>
    </button>
  );
}

interface ParticleDot {
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface PlaceholdersAndVanishPromptProps {
  placeholders: string[];
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  isRunning?: boolean;
  actionButton?: React.ReactNode;
}

/**
 * Adapted from Aceternity UI's PlaceholdersAndVanishInput (`ui.aceternity.com/components/placeholders-and-vanish-input`),
 * supporting rotating prompt hints, multi-line IDE textarea entry, and canvas dissolve feedback on send.
 */
export function PlaceholdersAndVanishPrompt({
  placeholders,
  value,
  onChange,
  onSubmit,
  onStop,
  isRunning = false,
  actionButton,
}: PlaceholdersAndVanishPromptProps): React.JSX.Element {
  const [currentPlaceholder, setCurrentPlaceholder] = useState(0);
  const [vanishing, setVanishing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dotsRef = useRef<ParticleDot[]>([]);

  useEffect(() => {
    if (placeholders.length <= 1) return undefined;
    const id = setInterval(() => {
      setCurrentPlaceholder((prev) => (prev + 1) % placeholders.length);
    }, 3600);
    return () => clearInterval(id);
  }, [placeholders]);

  const drawTextToCanvas = useCallback((text: string): number => {
    const canvas = canvasRef.current;
    const ta = textareaRef.current;
    if (!canvas || !ta) return 0;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;

    canvas.width = 480;
    canvas.height = 96;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const styles = getComputedStyle(ta);
    ctx.font = `400 13px ${styles.fontFamily}`;
    ctx.fillStyle = '#ededed';
    ctx.fillText(text.slice(0, 72), 4, 24);

    const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const dots: ParticleDot[] = [];
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < canvas.width; x += 2) {
        const idx = (y * canvas.width + x) * 4;
        if ((img[idx + 3] ?? 0) > 64) {
          dots.push({ x, y, r: 1, color: '#a1a1a6' });
        }
      }
    }
    dotsRef.current = dots;
    return dots.reduce((max, p) => (p.x > max ? p.x : max), 0);
  }, []);

  const triggerVanishAndSubmit = (): void => {
    const trimmed = value.trim();
    if (!trimmed || vanishing) return;
    const maxX = drawTextToCanvas(trimmed);
    onSubmit();

    if (dotsRef.current.length === 0) return;
    setVanishing(true);
    let pos = maxX;
    const step = (): void => {
      pos -= 12;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) {
        setVanishing(false);
        return;
      }
      const next: ParticleDot[] = [];
      for (const p of dotsRef.current) {
        if (p.x < pos) {
          next.push(p);
        } else if (p.r > 0.1) {
          next.push({
            x: p.x + (Math.random() > 0.5 ? 1 : -1),
            y: p.y + (Math.random() > 0.5 ? 0.8 : -0.8),
            r: p.r - 0.08,
            color: p.color,
          });
        }
      }
      dotsRef.current = next;
      ctx.clearRect(pos, 0, canvas.width, canvas.height);
      for (const p of next) {
        if (p.x >= pos) {
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, Math.max(0.5, p.r), Math.max(0.5, p.r));
        }
      }
      if (next.length > 0 && pos > -40) {
        requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setVanishing(false);
      }
    };
    requestAnimationFrame(step);
  };

  return (
    <div className="relative rounded-[12px] border border-[#ededed]/[0.08] bg-[#19191c] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors duration-150 focus-within:border-[#3b82f6]/50">
      <div className="relative">
        <canvas
          ref={canvasRef}
          className={cn(
            'pointer-events-none absolute inset-0 h-14 w-full',
            vanishing ? 'opacity-100' : 'opacity-0'
          )}
        />
        <textarea
          ref={textareaRef}
          rows={2}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!isRunning) triggerVanishAndSubmit();
            }
          }}
          aria-label="Prompt input"
          className={cn(
            'relative z-10 w-full resize-none bg-transparent px-2 py-1.5 text-[13px] leading-5 text-[#ededed] focus:outline-none',
            vanishing && 'text-transparent'
          )}
        />
        <AnimatePresence mode="wait">
          {!value && !vanishing && (
            <motion.span
              key={currentPlaceholder}
              initial={{ y: 4, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -4, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute left-2 top-1.5 right-2 truncate text-[13px] leading-5 text-[#85858b]"
            >
              {placeholders[currentPlaceholder]}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#ededed]/[0.06] pt-2">
        <div className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] text-[#85858b]">
          <kbd className="rounded-[4px] border border-[#ededed]/10 bg-[#222226] px-1 py-0.5 font-mono text-[10px] text-[#a1a1a6]">
            Enter
          </kbd>
          <span>send</span>
          <span className="hidden items-center gap-1 min-[315px]:inline-flex">
            <span className="text-[#ededed]/20">·</span>
            <kbd className="rounded-[4px] border border-[#ededed]/10 bg-[#222226] px-1 py-0.5 font-mono text-[10px] text-[#a1a1a6]">
              Shift+Enter
            </kbd>
            <span>line</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {actionButton}
          {isRunning ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#e5484d]/30 bg-[#e5484d]/15 px-3 text-[13px] font-medium text-[#e5484d] transition-colors duration-150 hover:bg-[#e5484d]/25"
            >
              Stop
            </button>
          ) : (
            <HoverBorderGradientButton
              type="button"
              disabled={!value.trim()}
              onClick={triggerVanishAndSubmit}
              className="whitespace-nowrap"
            >
              Send
            </HoverBorderGradientButton>
          )}
        </div>
      </div>
    </div>
  );
}
