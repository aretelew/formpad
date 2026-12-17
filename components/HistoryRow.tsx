'use client';

import { useEffect, useRef, useState } from 'react';
import MathField from './MathField';
import { useSignatureHelp } from './SignatureHelp';
import type { MathQuillHandlers } from '@/lib/loadMathQuill';
import StaticMath from './StaticMath';
import { AUTO_COMMANDS, AUTO_OPERATOR_NAMES } from '@/lib/shortcuts';
import type { Entry } from './Calculator';
import type { FieldHandle } from '@/types/mathfield';

// The input and its result share a size, so the two sides match.
const MATH_STYLE = { fontSize: '17px' } as const;

const FIELD_OPTIONS = {
  autoOperatorNames: AUTO_OPERATOR_NAMES,
  autoCommands: AUTO_COMMANDS,
  // "3%" reads "3% of", as the keypad's % key writes it and Desmos types it.
  typingPercentWritesPercentOf: true,
  // ^ and _ need something on their left, as in Desmos: in an empty exponent
  // they do nothing, rather than nesting another empty exponent inside it.
  supSubsRequireOperand: true,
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
  // The last result that wasn't waiting on Giac. While a solve is pending, the
  // row keeps showing it, faded, rather than flickering blank at each keystroke.
  const pending = entry.source === 'pending';
  const [settled, setSettled] = useState({ result: entry.result, source: entry.source });
  if (!pending && (settled.result !== entry.result || settled.source !== entry.source)) {
    setSettled({ result: entry.result, source: entry.source });
  }
  const shown = pending ? settled : entry;

  const mfHandleRef = useRef<FieldHandle | null>(null);
  const fieldContainerRef = useRef<HTMLDivElement>(null);
  const signatureHelp = useSignatureHelp(fieldContainerRef, mfHandleRef);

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
    cursorMove: signatureHelp.onCursorMove,
  };

  // The field shows entry.latex. Typing changes both together, so this only
  // acts when the text changes from outside: undo, redo, or a row that undo
  // brings back (it mounts empty).
  const loadLatex = (latex: string) => {
    const field = mfHandleRef.current;
    if (field && field.getLatex() !== latex) field.setLatex(latex);
  };
  useEffect(() => loadLatex(entry.latex), [entry.latex]);

  const handleMount = (field: FieldHandle) => {
    mfHandleRef.current = field;
    registerField(entry.id, field);
    loadLatex(entry.latex);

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
          style={{ ...MATH_STYLE, cursor: 'text' }}
        />
        {signatureHelp.popup}
      </div>
      {shown.result ? (
        <span
          data-result
          className={`flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-opacity ${pending ? 'opacity-50' : ''}`}
        >
          {shown.source === 'error' || shown.source === 'undefined' ? (
            <span
              className={`math-font ${shown.source === 'error' ? 'text-destructive' : 'text-foreground'}`}
              style={MATH_STYLE}
            >
              = {shown.result}
            </span>
          ) : (
            <StaticMath latex={'= ' + shown.result} className="math-font text-foreground" style={MATH_STYLE} />
          )}
        </span>
      ) : (
        pending && (
          // Solving with nothing to show yet: Giac is loading, or slow. Fades
          // in only if the wait is long enough to notice.
          <span data-result aria-label="Solving" className="solve-pending math-font text-muted-foreground shrink-0" style={MATH_STYLE}>
            = …
          </span>
        )
      )}
    </div>
  );
}
