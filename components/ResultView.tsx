'use client';

import { useState, type CSSProperties } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import StaticMath from './StaticMath';
import { pressHandlers } from './press';
import type { RowResult } from '@/lib/evaluateRows';

/**
 * A row's result, after "=". While a solve waits for Giac, the row keeps
 * showing its last result, faded, rather than going blank at each keystroke;
 * with none to show, "= …" fades in once the wait is long enough to notice.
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
  const [settled, setSettled] = useState({ result, source, reason });
  if (!pending && (settled.result !== result || settled.source !== source || settled.reason !== reason)) {
    setSettled({ result, source, reason });
  }
  const shown = pending ? settled : { result, source, reason };

  if (!shown.result) {
    return pending ? (
      <span data-result role="status" aria-label="Solving" className="solve-pending math-font text-muted-foreground shrink-0" style={style}>
        = …
      </span>
    ) : null;
  }
  return (
    <span
      data-result
      className={`flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-opacity ${pending ? 'opacity-50' : ''}`}
    >
      {shown.reason ? (
        <ExplainedError text={shown.result} reason={shown.reason} style={style} />
      ) : shown.source === 'error' || shown.source === 'undefined' ? (
        <span className={`math-font ${shown.source === 'error' ? 'text-destructive' : 'text-foreground'}`} style={style}>
          = {shown.result}
        </span>
      ) : (
        <StaticMath latex={'= ' + shown.result} className="math-font text-foreground" style={style} />
      )}
      {showsExact !== undefined && !pending && <FormSwitch exact={showsExact} onSwitch={onSwitchForm} />}
    </span>
  );
}

/**
 * An error that knows why it happened (a solve that failed): red as any
 * error, underlined, with `reason` on hover or focus.
 */
function ExplainedError({ text, reason, style }: { text: string; reason: string; style: CSSProperties }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        delay={0}
        aria-label={`${text}: ${reason}`}
        // Keeps the caret in the input when clicked.
        onMouseDown={(event) => event.preventDefault()}
        className="math-font cursor-help text-destructive underline decoration-destructive/40 decoration-dotted underline-offset-4 hover:decoration-solid hover:decoration-destructive data-[popup-open]:decoration-solid data-[popup-open]:decoration-destructive"
        style={style}
      >
        = {text}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={8}>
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
