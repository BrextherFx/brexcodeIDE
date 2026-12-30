import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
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
        <AnimatePresence mode="popLayout" initial={false}>
          {!value && !vanishing && (
            <motion.span
              key={currentPlaceholder}
              initial={{ y: 4, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -4, opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-2 top-1.5 right-2 truncate text-[13px] leading-5 text-[#9c9ca4]"
            >
              {placeholders[currentPlaceholder]}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#ededed]/[0.07] pt-2">
        <div className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] text-[#9c9ca4]">
          <kbd className="rounded-[4px] border border-[#ededed]/12 bg-[#222226] px-1 py-0.5 font-mono text-[10px] text-[#c4c4ca]">
            Enter
          </kbd>
          <span>send</span>
          <span className="hidden items-center gap-1 min-[390px]:inline-flex">
            <span className="text-[#ededed]/20">·</span>
            <kbd className="rounded-[4px] border border-[#ededed]/12 bg-[#222226] px-1 py-0.5 font-mono text-[10px] text-[#c4c4ca]">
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

/**
 * Adapted from Aceternity UI Dot Background (`ui.aceternity.com/components/grid-and-dot-backgrounds`).
 * Renders a restrained Graphite dot matrix with radial edge fade so foreground content holds contrast.
 */
export function DotBackground({
  className,
}: {
  className?: string;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        className
      )}
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(rgba(237, 237, 237, 0.14) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          maskImage:
            'radial-gradient(ellipse 72% 64% at 50% 42%, black 22%, transparent 82%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 72% 64% at 50% 42%, black 22%, transparent 82%)',
        }}
      />
    </div>
  );
}

/**
 * Adapted from Aceternity UI Spotlight (`ui.aceternity.com/components/spotlight`),
 * subtle ambient lighting aligned to BrexCode's cool Graphite + Cobalt system.
 */
export function Spotlight({
  className,
  fill = '#3b82f6',
}: {
  className?: string;
  fill?: string;
}): React.JSX.Element {
  return (
    <motion.svg
      aria-hidden="true"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        'pointer-events-none absolute h-[145%] w-[125%] max-w-none',
        className
      )}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#bx-spotlight-filter)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill={fill}
          fillOpacity="0.11"
        />
      </g>
      <defs>
        <filter
          id="bx-spotlight-filter"
          x="0.860352"
          y="0.838989"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="165" result="effect1_foregroundBlur" />
        </filter>
      </defs>
    </motion.svg>
  );
}

const BEAM_PATHS = [
  'M-380 -189C-380 -189 -312 216 152 343C616 470 684 875 684 875',
  'M-320 -210C-320 -210 -252 195 212 322C676 449 744 854 744 854',
  'M-240 -230C-240 -230 -160 175 290 302C740 429 820 834 820 834',
  'M-140 -250C-140 -250 -40 160 390 290C820 420 920 820 920 820',
  'M-20 -265C-20 -265 95 148 510 278C925 408 1040 805 1040 805',
  'M110 -275C110 -275 235 135 635 268C1035 401 1165 795 1165 795',
  'M250 -285C250 -285 385 125 765 258C1145 391 1295 785 1295 785',
  'M390 -295C390 -295 535 115 900 248C1265 381 1425 775 1425 775',
] as const;

/**
 * Adapted from Aceternity UI BackgroundBeams (`ui.aceternity.com/components/background-beams`),
 * animated curved SVG beams swept gently across the standalone Agent Studio canvas.
 */
export const BackgroundBeams = React.memo(function BackgroundBeams({
  className,
}: {
  className?: string;
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden [mask-image:radial-gradient(ellipse_at_center,white_25%,transparent_88%)]',
        className
      )}
    >
      <svg
        className="h-full w-full min-w-[960px]"
        viewBox="0 0 900 540"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        {BEAM_PATHS.map((d, index) => (
          <path
            key={d}
            d={d}
            stroke={`url(#bx-beam-grad-${index})`}
            strokeWidth="1"
            strokeOpacity="0.48"
          />
        ))}
        <defs>
          {BEAM_PATHS.map((_, index) => (
            <motion.linearGradient
              key={index}
              id={`bx-beam-grad-${index}`}
              gradientUnits="userSpaceOnUse"
              initial={{ x1: '0%', y1: '0%', x2: '0%', y2: '0%' }}
              animate={{
                x1: ['0%', '100%'],
                x2: ['0%', '92%'],
                y1: ['0%', '100%'],
                y2: ['0%', '96%'],
              }}
              transition={{
                duration: 10 + (index % 4) * 2.5,
                ease: 'linear',
                repeat: Infinity,
                repeatType: 'loop',
                delay: index * 0.7,
              }}
            >
              <stop stopColor="#3b82f6" stopOpacity="0" />
              <stop offset="35%" stopColor="#60a5fa" stopOpacity="0.45" />
              <stop offset="65%" stopColor="#a1a1aa" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
            </motion.linearGradient>
          ))}
        </defs>
      </svg>
    </div>
  );
});

/**
 * Inspired by transitions.dev (`github.com/Jakubantalik/transitions.dev`):
 * Structural dashed wireframe skeleton rows for search bars & command palettes during loading or filtering.
 */
export function SearchSkeletonRows({
  rows = 3,
  compact = false,
  label,
}: {
  rows?: number;
  compact?: boolean;
  label?: string;
}): React.JSX.Element {
  const widths = ['w-[68%]', 'w-[52%]', 'w-[78%]', 'w-[60%]'];
  return (
    <div
      role="status"
      aria-label={label || 'Loading items'}
      className={cn('space-y-1.5', compact ? 'px-1 py-1' : 'px-2 py-2')}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'flex items-center justify-between gap-2 rounded-[7px] border border-dashed border-[#ededed]/[0.09] bg-[#161618]/65 px-2.5',
            compact ? 'h-8' : 'h-10'
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="h-3.5 w-3.5 shrink-0 rounded-[4px] bg-[#ededed]/[0.08]" />
            <span
              className={cn(
                'relative block h-2.5 overflow-hidden rounded-[4px] bg-[#ededed]/[0.07]',
                widths[i % widths.length]
              )}
            >
              <motion.span
                aria-hidden="true"
                initial={{ x: '-100%' }}
                animate={{ x: '100%' }}
                transition={{
                  duration: 1.4,
                  repeat: Infinity,
                  ease: [0.16, 1, 0.3, 1],
                  delay: i * 0.12,
                }}
                className="absolute inset-0 bg-gradient-to-r from-transparent via-[#ededed]/[0.16] to-transparent"
              />
            </span>
          </div>
          <span className="h-2.5 w-10 shrink-0 rounded-[4px] bg-[#ededed]/[0.05]" />
        </div>
      ))}
    </div>
  );
}

/**
 * Inspired by transitions.dev (`github.com/Jakubantalik/transitions.dev`):
 * Animated command-line skeleton bar with subtle wireframe pulse for indexing or command warmup states.
 */
export function CommandLineSkeleton({
  prefix = '$',
  text = 'Indexing repository symbols...',
  className,
}: {
  prefix?: string;
  text?: string;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      role="status"
      className={cn(
        'flex h-8 items-center gap-2 rounded-[8px] border border-dashed border-[#ededed]/[0.11] bg-[#141417] px-2.5 font-mono text-[11px] text-[#9c9ca4]',
        className
      )}
    >
      <span className="text-[#3b82f6]">{prefix}</span>
      <span className="truncate">{text}</span>
      <span className="relative ml-auto h-2 w-14 overflow-hidden rounded-full bg-[#ededed]/[0.08]">
        <motion.span
          aria-hidden="true"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ duration: 1.3, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0 bg-gradient-to-r from-transparent via-[#3b82f6]/55 to-transparent"
        />
      </span>
    </div>
  );
}

export interface SearchClearInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  shortcutHint?: string;
  containerClassName?: string;
}

/**
 * Search bar / command input pairing transitions.dev smooth blur-dissolve clear transition
 * with aiforui.dev tactile focus geometry.
 */
export const SearchClearInput = React.forwardRef<HTMLInputElement, SearchClearInputProps>(
  function SearchClearInput(
    {
      value,
      onChange,
      onClear,
      shortcutHint,
      containerClassName,
      className,
      placeholder = 'Search...',
      ...props
    },
    ref
  ): React.JSX.Element {
    return (
      <div className={cn('relative flex items-center', containerClassName)}>
        <Search
          size={13}
          className="pointer-events-none absolute left-2.5 text-[#8e8e95]"
        />
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'h-8 w-full rounded-[8px] border border-[#ededed]/[0.08] bg-[#111113] pl-8 pr-14 text-[12px] text-[#ededed] placeholder:text-[#8e8e95] transition-colors duration-150 focus:border-[#3b82f6]/55 focus:outline-none',
            className
          )}
          {...props}
        />
        <div className="absolute right-2 flex items-center gap-1">
          <AnimatePresence mode="wait" initial={false}>
            {value.length > 0 ? (
              <motion.button
                key="clear"
                type="button"
                aria-label="Clear search"
                initial={{ opacity: 0, scale: 0.75, filter: 'blur(4px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.75, filter: 'blur(4px)' }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => {
                  onChange('');
                  onClear?.();
                }}
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[5px] bg-[#222226] text-[#a1a1a6] transition-colors hover:bg-[#2a2a30] hover:text-[#ededed]"
              >
                <X size={11} />
              </motion.button>
            ) : shortcutHint ? (
              <motion.kbd
                key="hint"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.14 }}
                className="pointer-events-none rounded-[4px] border border-[#ededed]/10 bg-[#19191c] px-1.5 py-0.5 font-mono text-[10px] text-[#8e8e95]"
              >
                {shortcutHint}
              </motion.kbd>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    );
  }
);
