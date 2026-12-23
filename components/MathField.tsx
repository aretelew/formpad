'use client';

import { useEffect, useRef } from 'react';
import {
  loadMathQuill,
  type MathQuillConfig,
  type MathQuillField,
  type MathQuillHandlers,
} from '@/lib/loadMathQuill';
import { paste } from '@/lib/paste';
import type { FieldHandle } from '@/types/mathfield';
import { toast } from './Toast';

// Editable MathQuill field (vendored Desmos fork).
//
// The MathQuill instance is created once per mount, so `options` are read only
// then. `handlers` can change on every render: MathQuill always calls the latest
// ones, so callers can pass plain inline functions.
//
// `edit`/`edited` only report the user's edits: they are held back while
// MathQuill sets the field up and during `FieldHandle.setLatex`.
//
// `paste` writes pasted text, much of which MathQuill's own paste drops or gets
// wrong: LaTeX copied from a document, a √.

// Start loading with the page, not once the first field mounts. The fields
// themselves wait on the same promise, so a failure is theirs to report.
if (typeof window !== 'undefined') loadMathQuill().catch(() => {});

interface Props {
  options: Omit<MathQuillConfig, 'handlers'>;
  handlers: MathQuillHandlers;
  onMount: (handle: FieldHandle) => void;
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
    let silent = true;
    const h = () => latest.current.handlers;
    loadMathQuill().then((MQ) => {
      if (cancelled) return;
      const field = MQ.MathField(el, {
        ...latest.current.options,
        overridePaste: (e) => {
          if (mf && paste(mf, e) === 'unreadable') toast('Couldn’t read that. Nothing was pasted.');
          return true;
        },
        handlers: {
          edit: (m) => { if (!silent) h().edit?.(m); },
          edited: (m) => { if (!silent) h().edited?.(m); },
          enter: (m) => h().enter?.(m),
          reflow: (m) => h().reflow?.(m),
          upOutOf: (m) => h().upOutOf?.(m),
          downOutOf: (m) => h().downOutOf?.(m),
          moveOutOf: (dir, m) => h().moveOutOf?.(dir, m),
          deleteOutOf: (dir, m) => h().deleteOutOf?.(dir, m),
          selectOutOf: (dir, m) => h().selectOutOf?.(dir, m),
          cursorMove: (m) => h().cursorMove?.(m),
        },
      });
      mf = field;
      silent = false;
      latest.current.onMount({
        focus: () => field.focus(),
        blur: () => field.blur(),
        getLatex: () => field.latex(),
        setLatex: (v) => {
          silent = true;
          field.latex(v);
          silent = false;
        },
        keystroke: (key) => field.keystroke(key),
        write: (latex) => field.write(latex),
        cmd: (c) => field.cmd(c),
        typedText: (text) => field.typedText(text),
        matrixSize: () => field.matrixSize(),
        setMatrixSize: ({ rows, columns }) => field.setMatrixSize(rows, columns),
        el: () => el,
        cursorContext: () => field.cursorContext(),
      });
    });
    return () => {
      cancelled = true;
      mf?.revert();
    };
  }, []);

  return <span ref={elRef} className={className} style={style} onFocus={onFocus} />;
}
