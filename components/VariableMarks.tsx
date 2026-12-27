'use client';

import { useEffect, useState, type RefObject } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import StaticMath from './StaticMath';
import { kindsIn, wordsIn, type Definitions } from '@/lib/names';
import { findWords } from '@/lib/words';

// Marks the names in a row's math (app/globals.css draws the marks): constants
// are upright, and a variable with a value on the sheet has a dotted underline.
// Pointing at one shows its value, and lights every use of it.

/** Marks the names in a row, its result's included, as `data-kind` and `data-name` on their letters, and `data-at`, which letter of the name each is; and `data-gap` on those to set apart from the word before. */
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
  const mark = (letters: HTMLElement[], name: string | null) => {
    const kind = name && kindOf(name);
    letters.forEach((letter, i) => {
      if (kind) Object.assign(letter.dataset, { kind, name, at: String(i) });
      else for (const key of ['kind', 'name', 'at']) delete letter.dataset[key];
      delete letter.dataset.gap;
    });
  };
  const pieces = piecesOf(row);
  for (const { text, letters } of pieces) mark(letters, text && letters.length === 1 ? nameAt(letters) : null);
  for (const { start, end } of findWords(pieces.map(({ text }) => text), wordsIn(defined))) {
    const letters = pieces.slice(start, end).flatMap((piece) => piece.letters);
    mark(letters, nameAt(letters));
    // From the letters it is multiplied by, on either side: speed time, not speedtime.
    if (pieces[start - 1]?.text) letters[0].dataset.gap = '';
    if (pieces[end]?.text) pieces[end].letters[0].dataset.gap = '';
  }
}

/** The letters in a row, each on its own or with the others of a function's name. One with no text, as for the letters of a name's subscript, ends a run. */
function piecesOf(row: HTMLElement): { text: string | null; letters: HTMLElement[] }[] {
  const pieces: { text: string | null; letters: HTMLElement[] }[] = [];
  let previous: HTMLElement | null = null;
  for (const letter of row.querySelectorAll<HTMLElement>('.mq-root-block var')) {
    if (previous && nextOf(previous) !== letter) pieces.push({ text: null, letters: [] });
    const isFunction = letter.matches('.mq-operator-name');
    const last = pieces.at(-1);
    if (isInName(letter)) pieces.push({ text: null, letters: [letter] });
    else if (isFunction && last?.letters.length && previous!.matches('.mq-operator-name:not(.mq-last)')) {
      last.text += letter.textContent;
      last.letters.push(letter);
    } else pieces.push({ text: letter.textContent, letters: [letter] });
    previous = letter;
  }
  return pieces;
}

/** Whether `letter` is in the subscript of a name (`x_a`), and not under a function, ∫ or lim (`log_a`). */
function isInName(letter: HTMLElement): boolean {
  let before = letter.closest('.mq-sub')?.parentElement?.previousElementSibling;
  if (before?.matches('.mq-cursor')) before = before.previousElementSibling;
  return !!before?.matches('var:not(.mq-operator-name)');
}

/** The name `letters` are, with its subscript (`x_1`). */
function nameAt(letters: HTMLElement[]): string {
  const name = letters.map((letter) => letter.textContent).join('');
  // With the cursor in it, a subscript also has a zero-width space.
  const subscript = subscriptOf(letters.at(-1)!)?.textContent?.replace(/\u200b/g, '');
  return subscript ? `${name}_${subscript}` : name;
}

/** What is right after `letter`, but for the cursor. */
function nextOf(letter: HTMLElement): Element | null {
  const next = letter.nextElementSibling;
  return next?.matches('.mq-cursor') ? next.nextElementSibling : next;
}

function subscriptOf(letter: HTMLElement): HTMLElement | null {
  const next = nextOf(letter);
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

/** The first letter of the variable with a value in `row` that is at, or nearest within reach of, a point on the page. */
function variableNear(row: Element, x: number, y: number): HTMLElement | null {
  let nearest: { letter: HTMLElement; distance: number } | null = null;
  const letters = [...row.querySelectorAll<HTMLElement>('[data-kind="defined"]')];
  for (const [i, letter] of letters.entries()) {
    for (const part of partsOf(letter)) {
      const box = part.getBoundingClientRect();
      const dx = Math.max(box.left - x, x - box.right, 0);
      const dy = Math.max(box.top - y, y - box.bottom, 0);
      const distance = Math.hypot(dx, dy);
      if (dx <= REACH.x && dy <= REACH.y && (!nearest || distance < nearest.distance)) nearest = { letter: letters[i - Number(letter.dataset.at)], distance };
    }
  }
  return nearest?.letter ?? null;
}

/** The value of the variable in `containerRef` the mouse is at, with all its uses lit. */
export function VariablePeek({ containerRef, definitions }: { containerRef: RefObject<HTMLElement | null>; definitions: Definitions }) {
  // The row the mouse was last over, and the variable it is at there.
  const [row, setRow] = useState<Element | null>(null);
  const [letter, setLetter] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const container = containerRef.current!;
    const onPointerMove = (event: PointerEvent) => {
      // Not a tap, which is there to place the cursor, nor a drag, which selects.
      if (event.pointerType !== 'mouse' || event.buttons) return;
      const row = (event.target as HTMLElement).closest('[data-row]');
      setRow(row);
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
  if (!row || !definition) return null;
  return (
    <Tooltip.Root open>
      <Tooltip.Portal>
        {/* Within the row's width, so it keeps off the sidebar, but always below: the row is too short to hold it. */}
        <Tooltip.Positioner anchor={letter} side="bottom" sideOffset={8} collisionBoundary={row} collisionAvoidance={{ side: 'none' }}
          className="pointer-events-none">
          <Tooltip.Popup className="rounded-md border bg-popover px-2.5 py-1.5 text-sm text-popover-foreground shadow-md">
            <StaticMath latex={definition} groupDigits className="math-font" />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
