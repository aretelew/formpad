'use client';

import { memo, useEffect, useRef } from 'react';
import MathField from './MathField';
import { useSignatureHelp } from './SignatureHelp';
import { useNameMarks } from './VariableMarks';
import type { MathQuillHandlers } from '@/lib/loadMathQuill';
import ResultView from './ResultView';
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
  // Typing one of these after x^2 (or x_1) leaves the exponent, as in Desmos.
  // As the first thing in it they stay, so x^-1 works.
  charsThatBreakOutOfSupSub: '+-*=<>',
  // A bracket closes only one of its own kind, as in Desmos: otherwise the
  // first | of (|x|) closes the parenthesis.
  restrictMismatchedBrackets: 'none',
} as const;

/** A row's box, also drawn empty before the sheets load (components/CalculatorPlaceholder.tsx). */
export const ROW_BOX = 'flex items-center gap-2 px-4 py-2.5 border-t border-border min-h-[60px] bg-background';
/** The least a row takes, as above: most rows are one line. */
export const ROW_HEIGHT = 60;

interface Props extends Entry {
  /** The names with a value on the sheet. */
  defined: ReadonlySet<string>;
  /** Whether it takes the focus once drawn, if it is empty. */
  focusOnMount: boolean;
  deletable: boolean;
  onCommit: (id: number, latex: string) => void;
  onLiveChange: (id: number, latex: string) => void;
  onDelete: (id: number) => void;
  onFocus: (id: number) => void;
  onNavigate: (id: number, direction: 'up' | 'down') => void;
  onSwitchForm: (id: number) => void;
  registerField: (id: number, handle: FieldHandle | null) => void;
}

/** Memoized, with the entry's parts as props: a change draws only the rows it changes. */
export default memo(function HistoryRow({
  id,
  latex,
  result,
  source,
  reason,
  showsExact,
  defined,
  focusOnMount,
  deletable,
  onCommit,
  onLiveChange,
  onDelete,
  onFocus,
  onNavigate,
  onSwitchForm,
  registerField,
}: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const mfHandleRef = useRef<FieldHandle | null>(null);
  const fieldContainerRef = useRef<HTMLDivElement>(null);
  const signatureHelp = useSignatureHelp(fieldContainerRef, mfHandleRef);
  useNameMarks(rowRef, latex, defined);

  // True only for brand-new empty entries that should grab focus on mount
  const shouldFocusOnMountRef = useRef(focusOnMount && !result && !latex);

  const handlers: MathQuillHandlers = {
    edit: (mf) => onLiveChange(id, mf.latex()),
    enter: (mf) => onCommit(id, mf.latex()),
    // dir is MathQuill's L (-1) or R (1); check < 0 for left (backspace boundary)
    deleteOutOf: (dir) => {
      if (dir < 0 && deletable) onDelete(id);
    },
    upOutOf: () => onNavigate(id, 'up'),
    downOutOf: () => onNavigate(id, 'down'),
    cursorMove: signatureHelp.onCursorMove,
  };

  // The field shows `latex`. Typing changes both together, so this only
  // acts when the text changes from outside: undo, redo, or a row that undo
  // brings back (it mounts empty).
  const loadLatex = () => {
    const field = mfHandleRef.current;
    if (field && field.getLatex() !== latex) field.setLatex(latex);
  };
  useEffect(loadLatex, [latex]);

  const handleMount = (field: FieldHandle) => {
    mfHandleRef.current = field;
    loadLatex();
    registerField(id, field);

    if (shouldFocusOnMountRef.current) {
      field.focus();
    }
  };

  // Deregister on unmount
  useEffect(() => {
    return () => {
      registerField(id, null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={rowRef}
      data-row
      className={ROW_BOX}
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
          onFocus={() => onFocus(id)}
          className="mq-field"
          // No min-height: the text sits at the top of the field, so a box taller
          // than the text leaves the extra space below it and lifts the text
          // above the row's center.
          style={{ ...MATH_STYLE, cursor: 'text' }}
        />
        {signatureHelp.popup}
      </div>
      <ResultView
        result={result}
        source={source}
        reason={reason}
        showsExact={showsExact}
        onSwitchForm={() => onSwitchForm(id)}
        style={MATH_STYLE}
      />
    </div>
  );
});
