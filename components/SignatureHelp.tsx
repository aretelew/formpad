'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { insertFunctionCall, type FunctionSignature } from '@/lib/functionHints';
import { readSignatureHelp, type SignatureContext } from '@/lib/signatureHelp';
import type { FieldHandle } from '@/types/mathfield';

// IDE-style signature help for a MathQuill field: a popup above the field that
// shows the signature of the call the cursor is in, with the current argument
// in semibold, or the functions matching a name being typed; either way each
// signature has a line on what the function does under it. As in an IDE, the
// signature follows the cursor, but suggestions show only while typing: moving
// the cursor closes them. Up and Down (or the pointer) select a suggestion,
// starting from the first; Tab or a click completes it (Enter still evaluates
// the row). Escape hides the popup until the next edit or cursor move.
//
// Pass `onCursorMove` as the field's `cursorMove` handler, and render `popup`.
// `containerRef` holds the field; its key and focus events are listened to.

const GAP = 6;

type Shown = { help: SignatureContext; left: number; bottom: number; selected: number };

export function useSignatureHelp(
  containerRef: React.RefObject<HTMLElement | null>,
  fieldRef: React.RefObject<FieldHandle | null>,
) {
  const [shown, setShown] = useState<Shown | null>(null);
  const state = useRef({
    frame: 0,
    dismissed: false,
    typing: false,
    latex: undefined as string | undefined,
    current: null as SignatureContext | null,
    // The selected suggestion, back to the first on every edit or cursor move.
    selected: 0,
  });

  const update = useCallback(() => {
    const s = state.current;
    const field = fieldRef.current;
    const el = field?.el();
    // Read now, not on the next frame: a key pressed before then (Tab, Enter)
    // must act on what the field holds, not on the previous edit's list.
    s.current =
      field && el && !s.dismissed && el.contains(document.activeElement)
        ? readSignatureHelp(field.cursorContext(), { suggestNames: s.typing })
        : null;
    // Only placing the popup waits for the frame, when layout has settled.
    cancelAnimationFrame(s.frame);
    s.frame = requestAnimationFrame(() => {
      const help = s.current;
      if (!el || !help) return setShown(null);
      const anchor = help.anchor.getBoundingClientRect();
      const top = el.getBoundingClientRect().top;
      setShown({ help, left: anchor.left, bottom: window.innerHeight - top + GAP, selected: s.selected });
    });
  }, [fieldRef]);

  const select = useCallback((index: number) => {
    state.current.selected = index;
    setShown((shown) => shown && { ...shown, selected: index });
  }, []);

  // Typing, deleting and moving the cursor all fire it; only an edit changes
  // the LaTeX.
  const onCursorMove = useCallback(
    (mf: { latex(): string }) => {
      const s = state.current;
      const latex = mf.latex();
      s.typing = latex !== s.latex;
      s.latex = latex;
      s.dismissed = false;
      s.selected = 0;
      update();
    },
    [update],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const s = state.current;

    // Capture phase, so these run before MathQuill's own key handling; a key
    // the popup handles is kept from MathQuill (and the browser) altogether.
    const onKeyDown = (e: KeyboardEvent) => {
      const help = s.current;
      if (!help) return;
      const consume = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === 'Escape') {
        // Only close the popup: MathQuill's Escape would move the cursor out of the call.
        consume();
        s.dismissed = true;
        update();
      } else if (help.kind !== 'name') {
        return;
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        // Instead of MathQuill's, which would move to the next or previous row;
        // with one match it stays selected.
        consume();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        select((s.selected + step + help.matches.length) % help.matches.length);
      } else if (e.key === 'Tab' && !e.shiftKey && fieldRef.current) {
        // Only Tab completes: Enter always evaluates the row.
        consume();
        complete(fieldRef.current, help, help.matches[s.selected] ?? help.matches[0]);
      }
    };
    container.addEventListener('keydown', onKeyDown, true);
    // Focusing a field (clicking into it) is not typing.
    const onFocusIn = () => {
      s.typing = false;
      s.latex = fieldRef.current?.getLatex();
      update();
    };
    container.addEventListener('focusin', onFocusIn);
    container.addEventListener('focusout', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);

    return () => {
      cancelAnimationFrame(s.frame);
      container.removeEventListener('keydown', onKeyDown, true);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('focusout', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [containerRef, fieldRef, update, select]);

  const popup = shown && <SignaturePopup shown={shown} fieldRef={fieldRef} onSelect={select} />;
  return { onCursorMove, popup };
}

// Padding of the call's signature, and of each row in the list of matches,
// with room on the left for the blue edge that marks the popup as a hint.
const ROW_PADDING = 'pt-1 pr-3 pb-[5px] pl-[13px]';
// The edge is drawn by each row, so the selected row's can be lighter.
const EDGE = 'shadow-[inset_3px_0_0_var(--primary)]';
const SELECTED_EDGE = 'shadow-[inset_3px_0_0_#9cc3ff]';

function SignaturePopup({
  shown: { help, left, bottom, selected },
  fieldRef,
  onSelect,
}: {
  shown: Shown;
  fieldRef: React.RefObject<FieldHandle | null>;
  onSelect: (index: number) => void;
}) {
  return createPortal(
    <div
      role="tooltip"
      // A card marked as a hint by a blue left edge (drawn by its rows).
      className="fixed z-50 min-w-max rounded-[3px_6px_6px_3px] border border-l-0 border-border overflow-hidden bg-[#222] text-[16px] leading-tight text-popover-foreground shadow-[0_8px_20px_-6px_rgb(0_0_0/0.6)] font-math"
      // Lined up with the function name, but shifted left if that would run off
      // the right edge (a translate's % is of the popup's own width).
      style={{ left, bottom, transform: `translateX(min(0px, calc(100vw - ${left}px - 100% - ${GAP}px)))` }}
      // Keep focus (and the cursor) in the field when the popup is clicked.
      onPointerDown={(e) => e.preventDefault()}
    >
      {help.kind === 'call' ? (
        <div className={`${EDGE} ${ROW_PADDING}`}>
          <SignatureWithDescription signature={help.signature} activeParam={help.activeParam} />
        </div>
      ) : (
        // Each match is shown as its call will be, so the popup doesn't change
        // when one is completed or "(" is typed. Rows span the card and are
        // divided by lines. The selected row is tinted blue rather than lighter
        // grey, so it reads as selected even when it is the only row, and its
        // edge is lighter, to stand apart from the tint.
        help.matches.map((signature, i) => (
          <button
            key={signature.name}
            type="button"
            className={`block w-full border-t border-border text-left first:border-t-0 ${i === selected ? `bg-primary/15 ${SELECTED_EDGE}` : EDGE} ${ROW_PADDING}`}
            onPointerMove={() => i !== selected && onSelect(i)}
            onPointerDown={(e) => {
              e.preventDefault();
              if (fieldRef.current) complete(fieldRef.current, help, signature);
            }}
          >
            <SignatureWithDescription signature={signature} />
          </button>
        ))
      )}
    </div>,
    document.body
  );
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

// Replace the typed letters with the function's name and an open call.
function complete(field: FieldHandle, help: Extract<SignatureContext, { kind: 'name' }>, signature: FunctionSignature) {
  for (let i = 0; i < help.typed.length; i++) field.keystroke('Backspace');
  insertFunctionCall(field, signature.name);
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
