'use client';

import { useEffect, useRef } from 'react';
import { loadMathQuill } from '@/lib/loadMathQuill';

// Renders LaTeX with the calculator's MathQuill (static, not editable) in a given
// font, so the lab shows exactly what the calculator input would look like.
export default function MathPreview({
  latex,
  font,
  italicVars,
  size,
}: {
  latex: string;
  font: string;
  italicVars: boolean;
  size: number;
}) {
  const elRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    let mq: MathQuill.v3.BaseMathQuill | null = null;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      el.textContent = latex;
      mq = MQ.StaticMath(el);
    });
    return () => {
      cancelled = true;
      mq?.revert();
    };
  }, [latex]);

  return (
    <div
      className="lab-mq"
      style={{
        '--lab-font': font,
        '--lab-var-style': italicVars ? 'italic' : 'normal',
      } as React.CSSProperties}
    >
      {/* Size goes on the MathQuill element itself, as in the calculator:
          MathQuill measures radicals and brackets against it. */}
      <span ref={elRef} style={{ fontSize: size }} />
    </div>
  );
}
