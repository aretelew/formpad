'use client';

// The keypad toolbar's controls. They all run the bar's full height, so the
// rule under a chosen option, and the hover under a button, sit on the line
// between the bar and the keys.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { pressHandlers } from './press';

/** A rule on the bar's bottom edge: a small raised tab, round on top and
 *  square where it meets the line. */
const RULE = 'absolute -bottom-px h-[3px] rounded-t-[3px]';

/** A rule under the chosen option that slides to the next one. Put `ref` on
 *  a `relative` box of buttons marked `data-option`, and `style` and
 *  `className` on the rule. */
function useSlidingRule(value: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const [slides, setSlides] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const chosen = el.querySelector<HTMLElement>(`[data-option="${value}"]`);
      if (!chosen) return;
      const x = chosen.offsetLeft, w = chosen.offsetWidth;
      setBox((b) => (b?.x === x && b.w === w ? b : { x, w }));
    };
    measure();
    // Widths change as the web font loads and as the bar changes size.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [value]);

  // The first position is drawn in place; only later moves slide.
  useEffect(() => {
    if (!box || slides) return;
    const frame = requestAnimationFrame(() => setSlides(true));
    return () => cancelAnimationFrame(frame);
  }, [box, slides]);

  return {
    ref,
    measured: box !== null,
    style: box ? { left: 0, width: box.w, transform: `translateX(${box.x}px)` } : { opacity: 0 },
    className: slides && 'transition-[transform,width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
  };
}

/** How each kind of choice is drawn. Hover is instant; only the rule moves. */
const TONES = {
  /** The key tabs: larger, the chosen one bold over the blue rule. */
  tab: {
    group: 'gap-4',
    option: 'text-[13px] py-3',
    chosen: 'text-foreground font-medium',
    other: 'text-muted-foreground hover:text-foreground',
    rule: 'bg-primary',
  },
  /** A setting: smaller and quieter, over a gray rule. */
  mode: {
    group: 'gap-3',
    option: 'text-xs',
    chosen: 'text-foreground',
    other: 'text-muted-foreground/50 hover:text-muted-foreground',
    rule: 'bg-muted-foreground',
  },
};

/** A choice of one option, as words; the chosen one has a rule on the edge. */
export function EdgeChoice<T extends string>({ label, options, labels, value, onChange, tone, className }: {
  label: string;
  options: readonly T[];
  labels?: Partial<Record<T, string>>;
  value: T;
  onChange: (option: T) => void;
  tone: keyof typeof TONES;
  className?: string;
}) {
  const rule = useSlidingRule(value);
  const t = TONES[tone];
  return (
    <div ref={rule.ref} role="radiogroup" aria-label={label} className={cn('relative flex self-stretch', t.group, className)}>
      {options.map((option) => (
        <button
          key={option}
          data-option={option}
          role="radio"
          aria-checked={option === value}
          {...pressHandlers(() => onChange(option))}
          className={cn('relative cursor-pointer whitespace-nowrap', t.option, option === value ? t.chosen : t.other)}
        >
          {labels?.[option] ?? option}
          {/* In the page the server sends, nothing is measured yet: the rule in its place, still. */}
          {option === value && !rule.measured && <span aria-hidden className={cn(RULE, 'inset-x-0', t.rule)} />}
        </button>
      ))}
      <span aria-hidden className={cn(RULE, t.rule, rule.className)} style={rule.style} />
    </div>
  );
}

/** How each kind of button lights up on hover: its icon and its rule. */
const BUTTON_TONES = {
  plain: { hover: 'enabled:hover:text-foreground', rule: 'bg-muted-foreground' },
  /** For a button that throws work away. */
  danger: { hover: 'enabled:hover:text-destructive', rule: 'bg-destructive' },
};

/** An icon button the bar's full height; on hover a rule in its tone shows
 *  on the edge under it, and stays while `active` (what it opened is open).
 *  Greyed out while `disabled`. */
export function EdgeButton({ label, active, tone = 'plain', onPress, className, children, ...attrs }: {
  label: string;
  active?: boolean;
  tone?: keyof typeof BUTTON_TONES;
  onPress: () => void;
  className?: string;
  children: React.ReactNode;
} & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'disabled' | 'aria-expanded' | 'aria-controls'>) {
  const t = BUTTON_TONES[tone];
  return (
    <button
      aria-label={label}
      title={label}
      {...attrs}
      {...pressHandlers(onPress)}
      className={cn(
        'group relative flex items-center justify-center w-8 sm:w-9 self-stretch',
        active ? 'text-foreground' : 'text-muted-foreground',
        t.hover,
        'enabled:cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
        className,
      )}
    >
      {children}
      <span aria-hidden className={cn(RULE, 'inset-x-2', t.rule, active ? 'opacity-100' : 'opacity-0 group-enabled:group-hover:opacity-100')} />
    </button>
  );
}

/** A line between groups that runs the bar's full height, to the keys' edge. */
export function EdgeDivider({ className }: { className?: string }) {
  return <span aria-hidden className={cn('w-px self-stretch bg-border', className)} />;
}
