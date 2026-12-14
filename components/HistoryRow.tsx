'use client';

import { useEffect, useRef } from 'react';
import MathField from './MathField';
import SignatureHelp from './SignatureHelp';
import type { MathQuillHandlers } from '@/lib/loadMathQuill';
import katex from 'katex';
import { Badge } from '@/components/ui/badge';
import { functionOperatorNames } from '@/lib/functionHints';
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
  const fieldContainerRef = useRef<HTMLDivElement>(null);

  // True only for brand-new empty entries that should grab focus on mount
  const shouldFocusOnMountRef = useRef(!entry.result && !entry.latex);

  const handlers: MathQuillHandlers = {
    edit: (mf) => onLiveChange(entry.id, mf.latex()),
    enter: (mf) => onCommit(entry.id, mf.latex()),
    // dir is MathQuill's L (-1) or R (1); check < 0 for left (backspace boundary)
    deleteOutOf: (dir) => {
      if (dir < 0 && deletable) onDelete(entry.id);
    },
    upOutOf: () => onNavigate(entry.id, 'up'),
    downOutOf: () => onNavigate(entry.id, 'down'),
  };

  const handleMount = (field: FieldHandle) => {
    mfHandleRef.current = field;
    registerField(entry.id, field);

    if (shouldFocusOnMountRef.current) {
      field.focus();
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
      <div ref={fieldContainerRef} className="flex flex-1 min-w-0 items-center overflow-hidden">
        <MathField
          options={FIELD_OPTIONS}
          handlers={handlers}
          onMount={handleMount}
          onFocus={() => onFocus(entry.id)}
          className="mq-field"
          // No min-height: the text sits at the top of the field, so a box taller
          // than the text leaves the extra space below it and lifts the text
          // above the row's center.
          style={{ fontSize: '20px', cursor: 'text' }}
        />
        <SignatureHelp containerRef={fieldContainerRef} fieldRef={mfHandleRef} />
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
