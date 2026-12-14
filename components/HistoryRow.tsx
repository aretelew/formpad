'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import MathField from './MathField';
import StaticMath from './StaticMath';
import type { MathQuillHandlers } from '@/lib/loadMathQuill';
import katex from 'katex';
import { Badge } from '@/components/ui/badge';
import { functionOperatorNames, getParameterHint, parameterHintLatex } from '@/lib/functionHints';
import type { Entry } from './Calculator';
import type { FieldHandle } from '@/types/mathfield';

const FIELD_OPTIONS = {
  autoOperatorNames: `sin cos tan ln log ${functionOperatorNames}`,
  autoCommands: 'pi theta',
};

// MathQuill draws the closing bracket of a call the user hasn't closed as a
// faint placeholder; typing ")" makes it solid. The hint only continues a call
// that is still open.
function endsInOpenCall(row: HTMLElement | null) {
  return !!row?.querySelector(
    '.mq-field-with-hint .mq-root-block > .mq-bracket-container:last-child > .mq-bracket-r.mq-ghost'
  );
}

interface Props {
  entry: Entry;
  deletable: boolean;
  onCommit: (id: number, latex: string) => void;
  onLiveChange: (id: number, latex: string) => void;
  onDelete: (id: number) => void;
  onFocus: (id: number) => void;
  onNavigate: (id: number, direction: 'up' | 'down') => void;
  registerField: (id: number, handle: FieldHandle | null) => void;
}

export default function HistoryRow({
  entry,
  deletable,
  onCommit,
  onLiveChange,
  onDelete,
  onFocus,
  onNavigate,
  registerField,
}: Props) {
  const mfHandleRef = useRef<FieldHandle | null>(null);
  const resultRef = useRef<HTMLSpanElement>(null);
  const fieldRowRef = useRef<HTMLDivElement>(null);
  const [liveLatex, setLiveLatex] = useState(entry.latex);
  const [focused, setFocused] = useState(false);
  const [callOpen, setCallOpen] = useState(false);

  // True only for brand-new empty entries that should grab focus on mount
  const shouldFocusOnMountRef = useRef(!entry.result && !entry.latex);

  const handlers: MathQuillHandlers = {
    edit: (mf) => {
      const latex = mf.latex();
      setLiveLatex(latex);
      onLiveChange(entry.id, latex);
    },
    enter: (mf) => onCommit(entry.id, mf.latex()),
    // dir is MathQuill's L (-1) or R (1); check < 0 for left (backspace boundary)
    deleteOutOf: (dir) => {
      if (dir < 0 && deletable) onDelete(entry.id);
    },
    upOutOf: () => onNavigate(entry.id, 'up'),
    downOutOf: () => onNavigate(entry.id, 'down'),
  };

  const handleMount = (field: FieldHandle) => {
    // setLatex doesn't fire `edit`, so keep the parameter hint in step here
    const handle: FieldHandle = {
      ...field,
      setLatex: (v) => {
        field.setLatex(v);
        setLiveLatex(v);
      },
    };
    mfHandleRef.current = handle;
    registerField(entry.id, handle);

    if (shouldFocusOnMountRef.current) {
      handle.focus();
    }
  };

  // Deregister on unmount
  useEffect(() => {
    return () => {
      registerField(entry.id, null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Render result via KaTeX whenever it changes
  useEffect(() => {
    if (!resultRef.current) return;
    if (!entry.result) {
      resultRef.current.textContent = '';
      return;
    }
    if (entry.source === 'error' || entry.source === 'undefined') {
      resultRef.current.textContent = '= ' + entry.result;
      return;
    }
    try {
      katex.render('= ' + entry.result, resultRef.current, {
        throwOnError: false,
        displayMode: false,
        output: 'html',
      });
    } catch {
      resultRef.current.textContent = '= ' + entry.result;
    }
  }, [entry.result, entry.source]);

  useEffect(() => {
    setLiveLatex(entry.latex);
  }, [entry.latex]);

  // Read the bracket after MathQuill has finished the edit: it marks a new
  // closing bracket as a placeholder only after firing `edit`. Blur and focus
  // can change it too.
  useLayoutEffect(() => {
    setCallOpen(endsInOpenCall(fieldRowRef.current));
  }, [liveLatex, focused]);

  // The hint is a typing aid: shown only while the field has focus
  const hint = getParameterHint(liveLatex);
  const showHint = !!hint && focused && (!hint.continuesCall || callOpen);

  return (
    <div
      className="flex items-center gap-2 px-4 py-2.5 border-t border-border min-h-[60px] bg-background"
      onClick={() => mfHandleRef.current?.focus()}
    >
      <div
        ref={fieldRowRef}
        className="flex flex-1 min-w-0 items-center overflow-hidden"
        data-hint-continues-call={(showHint && hint.continuesCall) || undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <MathField
          options={FIELD_OPTIONS}
          handlers={handlers}
          onMount={handleMount}
          onFocus={() => onFocus(entry.id)}
          className="mq-field mq-field-with-hint"
          style={{ cursor: 'text' }}
        />
        <StaticMath
          latex={showHint ? parameterHintLatex(hint) : ''}
          config={FIELD_OPTIONS}
          hidden={!showHint}
          className="mq-parameter-hint pointer-events-none select-none shrink-0 opacity-80"
          aria-hidden
        />
      </div>
      {entry.result && (
        <span className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
          {entry.source === 'wolfram' && (
            <Badge
              variant="secondary"
              className="text-[9px] px-1 py-0 h-4 bg-violet-600 text-white hover:bg-violet-600"
            >
              W
            </Badge>
          )}
          <span
            ref={resultRef}
            className={`math-font text-lg tabular-nums ${
              entry.source === 'error' ? 'text-destructive' : 'text-foreground'
            }`}
          />
        </span>
      )}
    </div>
  );
}
