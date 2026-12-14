'use client';

import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { insertFunctionCall, type FunctionSignature } from '@/lib/functionHints';
import { readSignatureHelp, type SignatureContext } from '@/lib/signatureHelp';
import type { FieldHandle } from '@/types/mathfield';

// IDE-style signature help for the MathQuill field inside `containerRef`: a
// popup above the field that shows the signature of the call the cursor is in,
// with the current argument in bold, or the functions matching a name being
// typed. As in an IDE, the signature follows the cursor, but suggestions show
// only while typing: moving the cursor closes them. Tab (or a click) completes
// the first (or clicked) suggestion; Escape hides the popup until the next
// edit or cursor move.

const GAP = 6;

interface Props {
  containerRef: React.RefObject<HTMLElement | null>;
  fieldRef: React.RefObject<FieldHandle | null>;
}

type Shown = { help: SignatureContext; left: number; bottom: number };

export default function SignatureHelp({ containerRef, fieldRef }: Props) {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame = 0;
    let dismissed = false;
    let typing = false;
    let latex = fieldRef.current?.getLatex();
    let current: SignatureContext | null = null;

    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = container.querySelector('.mq-editable-field');
        const help =
          field && !dismissed && field.contains(document.activeElement) ? readSignatureHelp(field, { suggestNames: typing }) : null;
        current = help;
        if (!field || !help) return setShown(null);
        const anchor = help.anchor.getBoundingClientRect();
        const top = field.getBoundingClientRect().top;
        setShown({ help, left: anchor.left, bottom: window.innerHeight - top + GAP });
      });
    };

    // Typing, deleting and moving the cursor all move MathQuill's cursor element;
    // only an edit changes the LaTeX.
    const observer = new MutationObserver(() => {
      const next = fieldRef.current?.getLatex();
      typing = next !== latex;
      latex = next;
      dismissed = false;
      update();
    });
    observer.observe(container, { childList: true, subtree: true });

    // Capture phase, so these run before MathQuill's own key handling.
    const onKeyDown = (e: KeyboardEvent) => {
      const help = current;
      if (!help) return;
      if (e.key === 'Escape') {
        // Only close the popup: MathQuill's Escape would move the cursor out of the call.
        e.preventDefault();
        e.stopPropagation();
        dismissed = true;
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
      typing = false;
      update();
    };
    container.addEventListener('focusin', onFocusIn);
    container.addEventListener('focusout', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      container.removeEventListener('keydown', onKeyDown, true);
      container.removeEventListener('focusin', onFocusIn);
      container.removeEventListener('focusout', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [containerRef, fieldRef]);

  if (!shown) return null;
  const { help, left, bottom } = shown;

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
  insertFunctionCall(field, signature.name);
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
