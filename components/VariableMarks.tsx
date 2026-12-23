'use client';

import { useEffect, useState, type RefObject } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import StaticMath from './StaticMath';
import { kindsIn, type Definitions } from '@/lib/names';

// Marks the names in a row's math (app/globals.css draws the marks): constants
// are upright, and a variable with a value on the sheet has a dotted underline.
// Pointing at one shows its value, and lights every use of it.

/** Marks the names in a row, its result's included, as `data-kind` and `data-name` on their letters. */
export function useNameMarks(rowRef: RefObject<HTMLElement | null>, latex: string, defined: ReadonlySet<string>) {
  useEffect(() => {
    const row = rowRef.current!;
    const mark = () => markNames(row, latex, defined);
    mark();
    // MathQuill draws letters as it loads, and again as they are edited.
    const observer = new MutationObserver(mark);
    observer.observe(row, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rowRef, latex, defined]);
}

function markNames(row: HTMLElement, latex: string, defined: ReadonlySet<string>) {
  const kindOf = kindsIn(latex, defined);
  for (const letter of row.querySelectorAll<HTMLElement>('.mq-root-block var')) {
    const name = nameAt(letter);
    const kind = name && kindOf(name);
    if (kind) {
      letter.dataset.kind = kind;
      letter.dataset.name = name;
    } else {
      delete letter.dataset.kind;
      delete letter.dataset.name;
    }
  }
}

/** The name `letter` starts, with its subscript (`x_1`); null for a letter of a function's name or of a subscript. */
function nameAt(letter: HTMLElement): string | null {
  if (letter.matches('.mq-operator-name, .mq-sub *')) return null;
  // With the cursor in it, a subscript also has a zero-width space.
  const subscript = subscriptOf(letter)?.textContent?.replace(/\u200b/g, '');
  return subscript ? `${letter.textContent}_${subscript}` : letter.textContent;
}

function subscriptOf(letter: HTMLElement): HTMLElement | null {
  let next = letter.nextElementSibling;
  if (next?.matches('.mq-cursor')) next = next.nextElementSibling;
  return next?.matches('.mq-supsub') ? next.querySelector<HTMLElement>(':scope > .mq-sub') : null;
}

/** What is drawn of the name `letter` starts. */
function partsOf(letter: HTMLElement): HTMLElement[] {
  const subscript = subscriptOf(letter);
  return subscript ? [letter, subscript] : [letter];
}

// How far from a variable the mouse still points at it, in px: letters are
// small, but another may be right beside it.
const REACH = { x: 4, y: 12 };

/** The variable with a value in `row` that is at, or nearest within reach of, a point on the page. */
function variableNear(row: Element, x: number, y: number): HTMLElement | null {
  let nearest: { letter: HTMLElement; distance: number } | null = null;
  for (const letter of row.querySelectorAll<HTMLElement>('[data-kind="defined"]')) {
    for (const part of partsOf(letter)) {
      const box = part.getBoundingClientRect();
      const dx = Math.max(box.left - x, x - box.right, 0);
      const dy = Math.max(box.top - y, y - box.bottom, 0);
      const distance = Math.hypot(dx, dy);
      if (dx <= REACH.x && dy <= REACH.y && (!nearest || distance < nearest.distance)) nearest = { letter, distance };
    }
  }
  return nearest?.letter ?? null;
}

/** The value of the variable in `containerRef` the mouse is at, with all its uses lit. */
export function VariablePeek({ containerRef, definitions }: { containerRef: RefObject<HTMLElement | null>; definitions: Definitions }) {
  const [letter, setLetter] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const container = containerRef.current!;
    const onPointerMove = (event: PointerEvent) => {
      // Not a tap, which is there to place the cursor, nor a drag, which selects.
      if (event.pointerType !== 'mouse' || event.buttons) return;
      const row = (event.target as HTMLElement).closest('[data-row]');
      setLetter(row && variableNear(row, event.clientX, event.clientY));
    };
    const close = () => setLetter(null);
    const listeners = new AbortController();
    const { signal } = listeners;
    container.addEventListener('pointermove', onPointerMove, { signal });
    container.addEventListener('pointerleave', close, { signal });
    container.addEventListener('pointerdown', close, { signal });
    container.addEventListener('scroll', close, { signal });
    // Before MathQuill or the signature help can stop it.
    container.addEventListener('keydown', close, { signal, capture: true });
    return () => listeners.abort();
  }, [containerRef]);

  const name = letter?.dataset.name;
  useEffect(() => {
    if (!name) return;
    const uses = [...containerRef.current!.querySelectorAll<HTMLElement>(`[data-name="${name}"]`)];
    const parts = uses.flatMap(partsOf);
    parts.forEach((part) => part.setAttribute('data-lit', ''));
    return () => parts.forEach((part) => part.removeAttribute('data-lit'));
  }, [containerRef, name]);

  const definition = name && definitions.get(name);
  if (!definition) return null;
  return (
    <Tooltip.Root open>
      <Tooltip.Portal>
        <Tooltip.Positioner anchor={letter} side="bottom" sideOffset={8} className="pointer-events-none">
          <Tooltip.Popup className="rounded-md border bg-popover px-2.5 py-1.5 text-sm text-popover-foreground shadow-md">
            <StaticMath latex={definition} groupDigits className="math-font" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
