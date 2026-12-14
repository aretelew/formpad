'use client';

import { useEffect, useRef } from 'react';
import { loadMathQuill } from '@/lib/loadMathQuill';

// Read-only MathQuill rendering of `latex`, laid out exactly like an editable
// MathField. MathQuill adds its own classes to the span, so `className` should
// not change after mount; use data attributes for state.

interface Props {
  latex: string;
  className?: string;
  'aria-hidden'?: boolean;
  [dataAttribute: `data-${string}`]: string | boolean | undefined;
}

export default function StaticMath({ latex, className, ...rest }: Props) {
  const elRef = useRef<HTMLSpanElement>(null);
  const fieldRef = useRef<MathQuill.v3.BaseMathQuill | null>(null);
  const latestLatex = useRef(latex);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      const field = MQ.StaticMath(el);
      field.latex(latestLatex.current);
      fieldRef.current = field;
    });
    return () => {
      cancelled = true;
      fieldRef.current?.revert();
      fieldRef.current = null;
    };
  }, []);

  // Before MathQuill loads, the mount effect picks up latestLatex instead
  useEffect(() => {
    latestLatex.current = latex;
    fieldRef.current?.latex(latex);
  }, [latex]);

  return <span ref={elRef} className={className} {...rest} />;
}
