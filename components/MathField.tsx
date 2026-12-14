'use client';

import { useEffect, useRef } from 'react';
import {
  loadMathQuill,
  type MathQuillConfig,
  type MathQuillField,
  type MathQuillHandlers,
} from '@/lib/loadMathQuill';

// Editable MathQuill field (vendored Desmos fork).
//
// The MathQuill instance is created once per mount, so `options` are read only
// then. `handlers` can change on every render: MathQuill always calls the latest
// ones, so callers can pass plain inline functions.

interface Props {
  options: Omit<MathQuillConfig, 'handlers'>;
  handlers: MathQuillHandlers;
  onMount: (mf: MathQuillField) => void;
  onFocus?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export default function MathField({ options, handlers, onMount, onFocus, className, style }: Props) {
  const elRef = useRef<HTMLSpanElement>(null);
  const latest = useRef({ options, handlers, onMount });
  useEffect(() => { latest.current = { options, handlers, onMount }; });

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    let mf: MathQuillField | null = null;
    const h = () => latest.current.handlers;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      mf = MQ.MathField(el, {
        ...latest.current.options,
        handlers: {
          edit: (m) => h().edit?.(m),
          edited: (m) => h().edited?.(m),
          enter: (m) => h().enter?.(m),
          reflow: (m) => h().reflow?.(m),
          upOutOf: (m) => h().upOutOf?.(m),
          downOutOf: (m) => h().downOutOf?.(m),
          moveOutOf: (dir, m) => h().moveOutOf?.(dir, m),
          deleteOutOf: (dir, m) => h().deleteOutOf?.(dir, m),
          selectOutOf: (dir, m) => h().selectOutOf?.(dir, m),
        },
      });
      latest.current.onMount(mf);
    });
    return () => {
      cancelled = true;
      mf?.revert();
    };
  }, []);

  return <span ref={elRef} className={className} style={style} onFocus={onFocus} />;
}
