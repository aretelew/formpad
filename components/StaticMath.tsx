'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { loadMathQuill, type MathQuillConfig, type MathQuillStaticField } from '@/lib/loadMathQuill';

// Read-only MathQuill rendering of `latex`, laid out exactly like an editable
// MathField. Give it the same `config` as the field it sits beside so letters
// turn into operator names the same way.
//
// The MathQuill instance is created once per mount, so `config` is read only
// then, and MathQuill adds its own classes to the span, so `className` must not
// change either. To show and hide it, keep it mounted and use `hidden`: that
// avoids recreating it, and a fresh mount would be empty until MathQuill loads.

interface Props {
  latex: string;
  config?: Omit<MathQuillConfig, 'handlers'>;
  className?: string;
  hidden?: boolean;
  'aria-hidden'?: boolean;
}

export default function StaticMath({ latex, config, className, hidden, 'aria-hidden': ariaHidden }: Props) {
  const elRef = useRef<HTMLSpanElement>(null);
  const fieldRef = useRef<MathQuillStaticField | null>(null);
  const latest = useRef({ latex, config });

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      const field = MQ.StaticMath(el, latest.current.config);
      field.latex(latest.current.latex);
      fieldRef.current = field;
    });
    return () => {
      cancelled = true;
      fieldRef.current?.revert();
      fieldRef.current = null;
    };
  }, []);

  // A layout effect, so new latex is drawn in the same frame as the field's edit
  useLayoutEffect(() => {
    latest.current.latex = latex;
    fieldRef.current?.latex(latex);
  }, [latex]);

  return <span ref={elRef} className={className} hidden={hidden} aria-hidden={ariaHidden} />;
}
