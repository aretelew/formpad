'use client';

import { useEffect, useRef } from 'react';
import katex from 'katex';
import { loadMathQuill, type MathQuillAPI } from '@/lib/loadMathQuill';

// Read-only math in MathQuill, the same renderer as the input, so results look
// like what was typed: same font, same symbols, same spacing.
//
// LaTeX that MathQuill can't parse (it renders nothing) falls back to KaTeX.

interface Props {
  latex: string;
  /** Space digits in groups of three, for results. Off for what the user
   *  typed, which shows as typed: the input doesn't group, and grouping from
   *  the right would move the gaps with every digit typed. */
  groupDigits?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

// Compute Engine groups digits with `\,`, which MathQuill reads as a comma.
// MathQuill groups digits itself (groupDigits), so drop them.
function forMathQuill(latex: string): string {
  return latex.replace(/\\,/g, '');
}

function render(MQ: MathQuillAPI, el: HTMLElement, latex: string, groupDigits: boolean): void {
  const target = document.createElement('span');
  el.replaceChildren(target);
  const mq = MQ.StaticMath(target, { enableDigitGrouping: groupDigits });
  mq.latex(forMathQuill(latex));
  if (latex.trim() && !mq.latex()) {
    mq.revert();
    katex.render(latex, target, { throwOnError: false, displayMode: false, output: 'html' });
  }
}

export default function StaticMath({ latex, groupDigits = false, className, style }: Props) {
  const elRef = useRef<HTMLSpanElement>(null);
  // Kept once loaded, so later results render synchronously (no blank frame
  // while the result updates live as the user types).
  const mqRef = useRef<MathQuillAPI | null>(null);

  useEffect(() => {
    const el = elRef.current!;
    if (mqRef.current) {
      render(mqRef.current, el, latex, groupDigits);
      return;
    }
    let cancelled = false;
    loadMathQuill().then((MQ) => {
      mqRef.current = MQ;
      if (!cancelled) render(MQ, el, latex, groupDigits);
    });
    return () => { cancelled = true; };
  }, [latex, groupDigits]);

  return <span ref={elRef} className={className} style={style} />;
}
