'use client';

import { useEffect, useRef } from 'react';
import { loadMathQuill, type MathField as MQField, type MathFieldConfig } from '@/lib/loadMathQuill';

// Editable MathQuill field (vendored Desmos fork). Replaces react-mathquill's
// EditableMathField.
//
// The field is created once per mount. `config` is read only at creation: keep
// handlers stable by having them read from refs. Later changes go through the
// MathQuill instance passed to `onMount`.

interface Props {
  config: MathFieldConfig;
  onMount: (mf: MQField) => void;
  onFocus?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export default function MathField({ config, onMount, onFocus, className, style }: Props) {
  const elRef = useRef<HTMLSpanElement>(null);
  const configRef = useRef(config);
  const onMountRef = useRef(onMount);
  useEffect(() => { onMountRef.current = onMount; });

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    let mf: MQField | null = null;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      mf = MQ.MathField(el, configRef.current);
      onMountRef.current(mf);
    });
    return () => {
      cancelled = true;
      mf?.revert();
    };
  }, []);

  return <span ref={elRef} className={className} style={style} onFocus={onFocus} />;
}
