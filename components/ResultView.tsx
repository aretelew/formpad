'use client';

import { useState, type CSSProperties } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import Spinner from './Spinner';
import StaticMath from './StaticMath';
import { pressHandlers } from './press';
import { FADE_OUT, useCutOff } from './useCutOff';
import { cn } from '@/lib/utils';
import { functionIn, isNeedsParentheses, type FailureReason, type NeedsParentheses, type RowResult } from '@/lib/rows';

// Why a row has no result, as its error's tooltip says it.
const FAILURE_REASONS: Record<Exclude<FailureReason, NeedsParentheses>, string> = {
  'too-large': 'The numbers are too large.',
  'timed-out': 'This took too long to work out.',
  unavailable: 'The calculator couldn’t load. Check your connection.',
  unsolved: 'No solution found.',
  sizes: 'The sizes don’t match.',
  'not-square': 'This needs a square matrix.',
  'no-inverse': 'This matrix has no inverse.',
  'not-for-matrices': 'This can’t be done with a matrix.',
  'derivative-order': 'Write the same order after d and after the variable, as in d²/dx².',
};

const explain = (reason: FailureReason) =>
  isNeedsParentheses(reason)
    ? `Use parentheses around the argument of ‘${functionIn(reason)}’.`
    : FAILURE_REASONS[reason];

/**
 * A row's result, after "=". While it is worked out, the row keeps showing its
 * last one, rather than going blank at each keystroke. Once the wait is long
 * enough to notice, a spinner alone takes its place.
 */
export default function ResultView({
  result,
  source,
  reason,
  showsExact,
  onSwitchForm,
  style,
}: RowResult & { onSwitchForm: () => void; style: CSSProperties }) {
  const pending = source === 'pending';
  const latest = { result, source, reason, showsExact };
  const [settled, setSettled] = useState(latest);
  if (
    !pending &&
    (settled.result !== result || settled.source !== source || settled.reason !== reason || settled.showsExact !== showsExact)
  ) {
    setSettled(latest);
  }
  const shown = pending ? settled : latest;

  if (!shown.result) {
    return pending ? (
      <span data-result className="result-room shrink-0" style={style}>
        <Waiting style={style} />
      </span>
    ) : null;
  }
  return (
    // However long the result, the input keeps some of the row.
    <span data-result className="relative flex max-w-[70%] shrink-0 items-center whitespace-nowrap">
      <span className={`flex min-w-0 items-center gap-1.5 ${pending ? 'result-stale' : ''}`}>
        {shown.source === 'error' && shown.reason ? (
          <ExplainedError text={shown.result} reason={explain(shown.reason)} hidden={pending} style={style} />
        ) : shown.source === 'error' || shown.source === 'undefined' ? (
          <span className={`math-font ${shown.source === 'error' ? 'text-destructive' : 'text-foreground'}`} style={style}>
            = {shown.result}
          </span>
        ) : (
          <MathResult latex={shown.result} style={style} />
        )}
        {shown.showsExact !== undefined && <FormSwitch exact={shown.showsExact} onSwitch={onSwitchForm} />}
      </span>
      {pending && (
        <span className="absolute right-0">
          <Waiting style={style} />
        </span>
      )}
    </span>
  );
}

/** A result as math. One too long for its place (a list of complex roots) scrolls sideways. */
function MathResult({ latex, style }: { latex: string; style: CSSProperties }) {
  const { ref, cutOff } = useCutOff<HTMLSpanElement>(latex);
  return (
    <span ref={ref} className={cn('min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none]', cutOff && FADE_OUT)}>
      <StaticMath latex={'= ' + latex} groupDigits className="math-font text-foreground" style={style} />
    </span>
  );
}

/** The spinner a row shows, at its right edge, until its result comes. */
function Waiting({ style }: { style: CSSProperties }) {
  return (
    <span role="status" aria-label="Calculating" className="result-pending flex text-muted-foreground" style={style}>
      <Spinner />
    </span>
  );
}

/**
 * An error that knows why it happened: red as any error, underlined, with
 * `reason` while hovered or focused, or after a tap (a touch screen has no
 * hover) until the next; never while `hidden`, as its row waits for another result.
 */
function ExplainedError({
  text,
  reason,
  hidden,
  style,
}: {
  text: string;
  reason: string;
  hidden: boolean;
  style: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((was) => !was);
  return (
    <Tooltip.Root open={open && !hidden} onOpenChange={setOpen}>
      <Tooltip.Trigger
        delay={0}
        // A click keeps it open; hover already opened it.
        closeOnClick={false}
        aria-label={`${text}: ${reason}`}
        // As pressHandlers, keeping the caret in the input; but a mouse press
        // doesn't toggle, since hovering has opened it.
        onPointerDown={(event) => {
          event.preventDefault();
          if (event.pointerType !== 'mouse') toggle();
        }}
        onClick={(event) => event.detail === 0 && toggle()}
        // Solid while open, however it opened: Base UI marks the trigger only
        // when it opened the tooltip itself, not when a tap did.
        className={`math-font cursor-help text-destructive underline underline-offset-4 ${
          open ? 'decoration-destructive decoration-solid' : 'decoration-destructive/40 decoration-dotted'
        }`}
        style={style}
      >
        = {text}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={8} className="z-40">
          <Tooltip.Popup className="rounded-md border bg-popover px-2.5 py-1.5 text-sm text-popover-foreground shadow-md">
            {reason}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/**
 * The round icon after a result that has an exact form, as in Desmos: it
 * switches this row between the exact form and the decimal, and is filled
 * while the row shows the exact form.
 */
function FormSwitch({ exact, onSwitch }: { exact: boolean; onSwitch: () => void }) {
  return (
    <button
      type="button"
      // A toggle's label stays the same; aria-pressed says which form shows.
      aria-label="Exact value"
      aria-pressed={exact}
      title={exact ? 'Show as a decimal' : 'Show the exact value'}
      {...pressHandlers(onSwitch)}
      className={`ml-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] transition-colors ${
        exact
          ? 'border-foreground bg-foreground text-background'
          : 'border-muted-foreground/50 text-muted-foreground hover:border-muted-foreground hover:text-foreground'
      }`}
    >
      <svg viewBox="0 0 12 12" className="size-3" fill="currentColor" aria-hidden="true">
        <rect x="3.5" y="0.5" width="5" height="4" rx="1" />
        <rect x="1" y="5.4" width="10" height="1.2" rx=".6" />
        <rect x="3.5" y="7.5" width="5" height="4" rx="1" />
      </svg>
    </button>
  );
}
