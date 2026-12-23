'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { insertFunctionCall, operatorName, type FunctionSignature } from '@/lib/functionHints';
import type { SignatureContext } from '@/lib/signatureHelp';
import { createSignatureHelpStore, type Completion } from '@/lib/signatureHelpStore';
import type { FieldHandle } from '@/types/mathfield';

// IDE-style signature help for a MathQuill field: a popup above the field that
// shows the signature of the call the cursor is in, with the current argument
// in semibold, or the functions matching a name being typed; either way each
// signature has a line on what the function does under it. What it shows, and
// what keys do to it, is lib/signatureHelpStore.ts; this file connects the
// store to the field and draws the popup.
//
// Pass `onCursorMove` as the field's `cursorMove` handler, and render `popup`.
// `containerRef` holds the field; its key and focus events are listened to.

const GAP = 6;
// The field's height, in ems, with the tallest one-line math in it: brackets
// around a subscript, as in (x₁). The popup keeps still until the field is taller.
const LINE_EM = 1.9;

export function useSignatureHelp(
  containerRef: React.RefObject<HTMLElement | null>,
  fieldRef: React.RefObject<FieldHandle | null>,
) {
  const [store] = useState(createSignatureHelpStore);
  const { help, selected } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  // Replace the typed letters with the function's name and an open call.
  const complete = useCallback(
    ({ typed, signature }: Completion) => {
      const field = fieldRef.current;
      if (!field) return;
      for (let i = 0; i < typed.length; i++) field.keystroke('Backspace');
      insertFunctionCall(field, operatorName(signature.name));
    },
    [fieldRef],
  );

  // Typing, deleting and moving the cursor all fire it.
  const onCursorMove = useCallback(
    (mf: { latex(): string }) => {
      const field = fieldRef.current;
      const focused = field && field.el().contains(document.activeElement);
      store.cursorMoved(mf.latex(), focused ? field.cursorContext() : null);
    },
    [fieldRef, store],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // Capture phase, so the popup's keys never reach MathQuill (or the browser).
    const onKeyDown = (e: KeyboardEvent) => {
      const result = store.key(e.key, e.shiftKey);
      if (!result) return;
      e.preventDefault();
      e.stopPropagation();
      if (result !== 'handled') complete(result);
    };
    const onFocusIn = () => {
      const field = fieldRef.current;
      if (field) store.focused(field.getLatex(), field.cursorContext());
    };
    const onFocusOut = () => store.blurred();
    container.addEventListener('keydown', onKeyDown, true);
    container.addEventListener('focusin', onFocusIn);
    container.addEventListener('focusout', onFocusOut);
    return () => {
      container.removeEventListener('keydown', onKeyDown, true);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('focusout', onFocusOut);
    };
  }, [containerRef, fieldRef, store, complete]);

  const popup = help && (
    <SignaturePopup help={help} selected={selected} fieldRef={fieldRef} onSelect={store.select} onComplete={complete} />
  );
  return { onCursorMove, popup };
}

// Padding of the call's signature, and of each row in the list of matches,
// with room on the left for the blue edge that marks the popup as a hint.
const ROW_PADDING = 'pt-1 pr-3 pb-[5px] pl-[13px]';
// The edge is drawn by each row, so in a list of matches only the selected row has it.
const EDGE = 'shadow-[inset_3px_0_0_var(--primary)]';

function SignaturePopup({
  help,
  selected,
  fieldRef,
  onSelect,
  onComplete,
}: {
  help: SignatureContext;
  selected: number;
  fieldRef: React.RefObject<FieldHandle | null>;
  onSelect: (index: number) => void;
  onComplete: (completion: Completion) => void;
}) {
  // Above the field, lined up with the name's first letter; measured before
  // paint, and again when the page scrolls or resizes.
  const [position, setPosition] = useState<{ left: number; bottom: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const field = fieldRef.current?.el();
      if (!field) return;
      // The field grows a little for brackets and scripts ("(" adds 0.2em),
      // and its row centres it, so its top moves. Above the field as if it
      // were at least LINE_EM tall, which keeps still until it is taller.
      const rect = field.getBoundingClientRect();
      const lineHeight = LINE_EM * parseFloat(getComputedStyle(field).fontSize);
      const top = rect.top + rect.height / 2 - Math.max(rect.height, lineHeight) / 2;
      setPosition({
        left: help.anchor.getBoundingClientRect().left,
        bottom: window.innerHeight - top + GAP,
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [help, fieldRef]);
  if (!position) return null;
  const { left, bottom } = position;

  return createPortal(
    <div
      role="tooltip"
      // A card marked as a hint by a blue left edge (drawn by its rows).
      className="fixed z-50 min-w-max rounded-[3px_6px_6px_3px] border border-l-0 border-border overflow-hidden bg-hint text-[16px] leading-tight text-popover-foreground shadow-[0_8px_20px_-6px_var(--hint-shadow)] font-math"
      // Shifted left if it would run off the right edge (a translate's % is of
      // the popup's own width).
      style={{ left, bottom, transform: `translateX(min(0px, calc(100vw - ${left}px - 100% - ${GAP}px)))` }}
      // Keep focus (and the cursor) in the field when the popup is clicked.
      onPointerDown={(e) => e.preventDefault()}
    >
      {help.kind === 'call' ? (
        <div className={`${EDGE} ${ROW_PADDING}`}>
          <SignatureWithDescription signature={help.signature} activeParam={help.activeParam} />
        </div>
      ) : (
        <MatchList help={help} selected={selected} onSelect={onSelect} onComplete={onComplete} />
      )}
    </div>,
    document.body
  );
}

// Each match is shown as its call will be, so the popup doesn't change when
// one is completed or "(" is typed. Rows span the card and are divided by
// lines; pointing at one selects it.
function MatchList({
  help: { typed, matches },
  selected,
  onSelect,
  onComplete,
}: {
  help: Extract<SignatureContext, { kind: 'name' }>;
  selected: number;
  onSelect: (index: number) => void;
  onComplete: (completion: Completion) => void;
}) {
  // The selected row has the blue edge and a blue tint. A lone match is
  // tinted only while pointed at, to show a click completes it; otherwise it
  // looks like the call's popup that "(" turns it into.
  const selectedRow = `${EDGE} ${matches.length > 1 ? 'bg-primary/15' : 'hover:bg-primary/15'}`;
  return matches.map((signature, i) => (
    <button
      key={signature.name}
      type="button"
      className={`block w-full cursor-pointer border-t border-border text-left first:border-t-0 ${ROW_PADDING} ${i === selected ? selectedRow : ''}`}
      onPointerMove={() => onSelect(i)}
      onPointerDown={(e) => {
        e.preventDefault();
        onComplete({ typed, signature });
      }}
    >
      <SignatureWithDescription signature={signature} />
    </button>
  ));
}

function SignatureWithDescription({ signature, activeParam }: { signature: FunctionSignature; activeParam?: number }) {
  return (
    <div>
      <Signature signature={signature} activeParam={activeParam} />
      <div className="whitespace-nowrap font-sans text-[12.5px] leading-[1.3] text-muted-foreground">
        {signature.description}
      </div>
    </div>
  );
}

function Signature({
  signature: { name, params, variadic },
  activeParam,
}: {
  signature: FunctionSignature;
  activeParam?: number;
}) {
  // Past the listed parameters of a variadic function, the "…" is the active one.
  const restActive = variadic && activeParam !== undefined && activeParam >= params.length;
  return (
    <span className="whitespace-nowrap">
      {name}
      <span className="text-muted-foreground">(</span>
      {params.map((param, i) => (
        <Fragment key={param}>
          {i > 0 && <span className="text-muted-foreground">, </span>}
          <span className={i === activeParam ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{param}</span>
        </Fragment>
      ))}
      {variadic && (
        <>
          <span className="text-muted-foreground">, </span>
          <span className={restActive ? 'font-semibold text-foreground' : 'text-muted-foreground'}>…</span>
        </>
      )}
      <span className="text-muted-foreground">)</span>
    </span>
  );
}
