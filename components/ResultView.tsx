'use client';

import { useState, type CSSProperties } from 'react';
import StaticMath from './StaticMath';
import type { RowResult } from '@/lib/evaluateRows';

/**
 * A row's result, after "=". While a solve waits for Giac, the row keeps
 * showing its last result, faded, rather than going blank at each keystroke;
 * with none to show, "= …" fades in once the wait is long enough to notice.
 */
export default function ResultView({ result, source, style }: RowResult & { style: CSSProperties }) {
  const pending = source === 'pending';
  const [settled, setSettled] = useState({ result, source });
  if (!pending && (settled.result !== result || settled.source !== source)) setSettled({ result, source });
  const shown = pending ? settled : { result, source };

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
      {shown.source === 'error' || shown.source === 'undefined' ? (
        <span className={`math-font ${shown.source === 'error' ? 'text-destructive' : 'text-foreground'}`} style={style}>
          = {shown.result}
        </span>
      ) : (
        <StaticMath latex={'= ' + shown.result} className="math-font text-foreground" style={style} />
      )}
    </span>
  );
}
