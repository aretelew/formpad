import { findSignature, signaturesStartingWith, type FunctionSignature } from './functionHints';

// What signature help should show for the cursor in a MathQuill field, read
// from the field's rendered DOM (MathQuill has no API for "where is the cursor"):
// - `call`: the cursor is inside `name( … )` of a known function. `activeParam`
//   is the argument it is in (commas before it at that level); it can exceed
//   the last parameter when too many arguments were typed.
// - `name`: the cursor is right after letters that start known function names
//   (only asked for while typing, like an IDE's suggestions).
// `anchor` is the first letter of the name, which the popup lines up with.
export type SignatureContext =
  | { kind: 'call'; signature: FunctionSignature; activeParam: number; anchor: Element }
  | { kind: 'name'; typed: string; matches: FunctionSignature[]; anchor: Element };

// Shortest partial name that brings up suggestions, so single-letter
// variables like `x` or `r` don't keep opening the popup.
const MIN_TYPED_NAME = 2;

export function readSignatureHelp(field: Element, { suggestNames }: { suggestNames: boolean }): SignatureContext | null {
  const cursor = field.querySelector('.mq-cursor');
  if (!cursor) return null;
  return enclosingCall(cursor) ?? (suggestNames ? partialName(cursor) : null);
}

// Innermost `name(` bracket around the cursor, like an IDE inside nested calls.
function enclosingCall(cursor: Element): SignatureContext | null {
  for (let child = cursor; child.parentElement; child = child.parentElement) {
    const block = child.parentElement;
    if (!block.matches('.mq-bracket-middle')) continue;
    const bracket = block.parentElement;
    if (!bracket?.querySelector(':scope > .mq-bracket-l.mq-paren')) continue;

    const name = lettersBefore(bracket, true);
    const signature = findSignature(name.map((v) => v.textContent).join(''));
    if (!signature) continue;

    let activeParam = 0;
    for (let el = child.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.matches('.mq-comma')) activeParam++;
    }
    return { kind: 'call', signature, activeParam, anchor: name[0] };
  }
  return null;
}

// Letters typed right before the cursor that start one or more function names.
// Earlier letters may be variables (`2xro` is 2·x·ro…), so try the longest run
// first, then shorter ones.
function partialName(cursor: Element): SignatureContext | null {
  // Not in the middle of a word: completing there would leave its end behind.
  if (cursor.nextElementSibling?.matches('var')) return null;
  const letters = lettersBefore(cursor, false);
  for (let i = 0; i <= letters.length - MIN_TYPED_NAME; i++) {
    const typed = letters.slice(i).map((v) => v.textContent).join('');
    const matches = signaturesStartingWith(typed);
    if (matches.length) return { kind: 'name', typed, matches, anchor: letters[i] };
  }
  return null;
}

// The run of letters right before `el`, in order. MathQuill renders each letter
// as a <var>; those of a recognised name like `round` are .mq-operator-name.
function lettersBefore(el: Element, operatorNamesOnly: boolean): Element[] {
  const selector = operatorNamesOnly ? 'var.mq-operator-name' : 'var';
  const letters: Element[] = [];
  for (let v = el.previousElementSibling; v?.matches(selector); v = v.previousElementSibling) {
    letters.unshift(v);
  }
  return letters;
}
