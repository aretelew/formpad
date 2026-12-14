'use client';

import { useEffect, useRef, useState } from 'react';
import MathField from './MathField';
import type { MathQuillHandlers } from '@/lib/loadMathQuill';
import katex from 'katex';
import { Badge } from '@/components/ui/badge';
import { functionOperatorNames, getFunctionParameterHint } from '@/lib/functionHints';
import type { Entry } from './Calculator';
import type { FieldHandle } from '@/types/mathfield';

const FIELD_OPTIONS = {
  autoOperatorNames: `sin cos tan ln log ${functionOperatorNames}`,
  autoCommands: 'pi theta',
};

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
  const [liveLatex, setLiveLatex] = useState(entry.latex);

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

  const parameterHint = getFunctionParameterHint(liveLatex);

  return (
    <div
      className="flex items-center gap-2 px-4 py-2.5 border-t border-border min-h-[60px] bg-background"
      onClick={(e) => {
        // Clicks on the result, or that end a text selection (double-click,
        // drag), leave the field alone: focusing it would erase the selection.
        if ((e.target as HTMLElement).closest('[data-result]')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed) return;
        mfHandleRef.current?.focus();
      }}
    >
      <div className="flex flex-1 min-w-0 items-center overflow-hidden">
        <MathField
          options={FIELD_OPTIONS}
          handlers={handlers}
          onMount={handleMount}
          onFocus={() => onFocus(entry.id)}
          className="mq-field mq-field-with-hint"
          style={{ fontSize: '20px', minHeight: '1.5em', cursor: 'text' }}
        />
        {parameterHint && (
          <span
            data-parameter-hint
            className="math-font pointer-events-none select-none shrink-0 pl-0.5 text-muted-foreground opacity-80"
            aria-hidden="true"
            style={{ fontSize: '20px' }}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(
                parameterHint.replace(/[a-zA-Z][a-zA-Z0-9]+/g, m => `\\text{${m}}`),
                { throwOnError: false, displayMode: false, output: 'html' }
              ),
            }}
          />
        )}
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
            data-result
            className={`math-font text-lg tabular-nums ${
              entry.source === 'error' ? 'text-destructive' : 'text-foreground'
            }`}
          />
        </span>
      )}
    </div>
  );
}
