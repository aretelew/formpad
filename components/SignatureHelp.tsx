'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { insertFunctionCall, operatorName, type FunctionSignature } from '@/lib/functionHints';
import { readSignatureHelp, type SignatureContext } from '@/lib/signatureHelp';
import type { FieldHandle } from '@/types/mathfield';

// IDE-style signature help for a MathQuill field: a popup above the field that
// shows the signature of the call the cursor is in, with the current argument
// in bold, or the functions matching a name being typed. As in an IDE, the
// signature follows the cursor, but suggestions show only while typing: moving
// the cursor closes them. Tab (or a click) completes the first (or clicked)
// suggestion; Escape hides the popup until the next edit or cursor move.
//
// Pass `onCursorMove` as the field's `cursorMove` handler, and render `popup`.
// `containerRef` holds the field; its key and focus events are listened to.

const GAP = 6;

type Shown = { help: SignatureContext; left: number; bottom: number };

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
  });

  const update = useCallback(() => {
    const s = state.current;
    cancelAnimationFrame(s.frame);
    s.frame = requestAnimationFrame(() => {
      const field = fieldRef.current;
      const el = field?.el();
      const help =
        field && el && !s.dismissed && el.contains(document.activeElement)
          ? readSignatureHelp(field.cursorContext(), { suggestNames: s.typing })
          : null;
      s.current = help;
      if (!el || !help) return setShown(null);
      const anchor = help.anchor.getBoundingClientRect();
      const top = el.getBoundingClientRect().top;
      setShown({ help, left: anchor.left, bottom: window.innerHeight - top + GAP });
    });
  }, [fieldRef]);

  // Typing, deleting and moving the cursor all fire it; only an edit changes
  // the LaTeX.
  const onCursorMove = useCallback(
    (mf: { latex(): string }) => {
      const s = state.current;
      const latex = mf.latex();
      s.typing = latex !== s.latex;
      s.latex = latex;
      s.dismissed = false;
      update();
    },
    [update],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const s = state.current;

    // Capture phase, so these run before MathQuill's own key handling.
    const onKeyDown = (e: KeyboardEvent) => {
      const help = s.current;
      if (!help) return;
      if (e.key === 'Escape') {
        // Only close the popup: MathQuill's Escape would move the cursor out of the call.
        e.preventDefault();
        e.stopPropagation();
        s.dismissed = true;
        update();
      } else if (e.key === 'Tab' && !e.shiftKey && help.kind === 'name' && fieldRef.current) {
        e.preventDefault();
        e.stopPropagation();
        complete(fieldRef.current, help, help.matches[0]);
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
  }, [containerRef, fieldRef, update]);

  const popup = shown && <SignaturePopup shown={shown} fieldRef={fieldRef} />;
  return { onCursorMove, popup };
}

function SignaturePopup({ shown: { help, left, bottom }, fieldRef }: { shown: Shown; fieldRef: React.RefObject<FieldHandle | null> }) {
  return createPortal(
    <div
      role="tooltip"
      className="fixed z-50 min-w-max rounded-md border border-border bg-popover px-2.5 py-1.5 text-[17px] leading-snug text-popover-foreground shadow-lg font-math"
      // Lined up with the function name, but shifted left if that would run off
      // the right edge (a translate's % is of the popup's own width).
      style={{ left, bottom, transform: `translateX(min(0px, calc(100vw - ${left}px - 100% - ${GAP}px)))` }}
      // Keep focus (and the cursor) in the field when the popup is clicked.
      onPointerDown={(e) => e.preventDefault()}
    >
      {help.kind === 'call' ? (
        <Signature signature={help.signature} activeParam={help.activeParam} />
      ) : (
        help.matches.map((signature, i) => (
          <button
            key={signature.name}
            type="button"
            className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-4 rounded px-1 text-left hover:bg-accent"
            onPointerDown={(e) => {
              e.preventDefault();
              if (fieldRef.current) complete(fieldRef.current, help, signature);
            }}
          >
            <Signature signature={signature} typed={help.typed} />
            {i === 0 && <kbd className="ml-auto font-sans text-[11px] text-muted-foreground">Tab</kbd>}
          </button>
        ))
      )}
    </div>,
    document.body
  );
}

// Replace the typed letters with the function's name and an open call.
function complete(field: FieldHandle, help: Extract<SignatureContext, { kind: 'name' }>, signature: FunctionSignature) {
  for (let i = 0; i < help.typed.length; i++) field.keystroke('Backspace');
  insertFunctionCall(field, operatorName(signature.name));
}

function Signature({
  signature: { name, params, variadic },
  activeParam,
  typed,
}: {
  signature: FunctionSignature;
  activeParam?: number;
  typed?: string;
}) {
  // Past the listed parameters of a variadic function, the "…" is the active one.
  const restActive = variadic && activeParam !== undefined && activeParam >= params.length;
  return (
    <span className="whitespace-nowrap">
      {typed ? (
        <>
          <span className="font-bold">{name.slice(0, typed.length)}</span>
          {name.slice(typed.length)}
        </>
      ) : (
        name
      )}
      <span className="text-muted-foreground">(</span>
      {params.map((param, i) => (
        <Fragment key={param}>
          {i > 0 && <span className="text-muted-foreground">, </span>}
          <span className={i === activeParam ? 'font-bold text-foreground' : 'text-muted-foreground'}>{param}</span>
        </Fragment>
      ))}
      {variadic && (
        <>
          <span className="text-muted-foreground">, </span>
          <span className={restActive ? 'font-bold text-foreground' : 'text-muted-foreground'}>…</span>
        </>
      )}
      <span className="text-muted-foreground">)</span>
    </span>
  );
}
