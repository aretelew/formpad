import { findSignature, signaturesStartingWith, type FunctionSignature } from './functionHints';
import type { MathQuillCursorContext } from './loadMathQuill';

// What signature help should show for the cursor in a MathQuill field, from
// what surrounds the cursor (the field's `cursorContext()`, read from
// MathQuill's own tree by our fork):
// - `call`: the cursor is inside `name( … )` of a known function. `activeParam`
//   is the argument it is in (commas before it at that level); it can exceed
//   the last parameter when too many arguments were typed.
// - `name`: the cursor is right after letters that start known function names
//   (only asked for while typing, like an IDE's suggestions).
// `anchor` is the first letter of the name, which the popup lines up with.
export type SignatureContext =
  | { kind: 'call'; signature: FunctionSignature; activeParam: number; anchor: HTMLElement }
  | { kind: 'name'; typed: string; matches: FunctionSignature[]; anchor: HTMLElement };

// Shortest partial name that brings up suggestions, so single-letter
// variables like `x` or `r` don't keep opening the popup.
const MIN_TYPED_NAME = 2;

export function readSignatureHelp(
  context: MathQuillCursorContext,
  { suggestNames }: { suggestNames: boolean },
): SignatureContext | null {
  return enclosingCall(context) ?? (suggestNames ? partialName(context) : null);
}

// Innermost `name(` around the cursor that is a known function, like an IDE
// inside nested calls.
function enclosingCall({ calls }: MathQuillCursorContext): SignatureContext | null {
  for (const { name, argIndex } of calls) {
    const signature = name.length ? findSignature(word(name)) : undefined;
    if (signature) return { kind: 'call', signature, activeParam: argIndex, anchor: name[0].el };
  }
  return null;
}

// Letters typed right before the cursor that start one or more function names.
// Earlier letters may be variables (`2xro` is 2·x·ro…), so try the longest run
// first, then shorter ones.
function partialName({ lettersBefore, letterAfter }: MathQuillCursorContext): SignatureContext | null {
  // Not in the middle of a word: completing there would leave its end behind.
  if (letterAfter) return null;
  for (let i = 0; i <= lettersBefore.length - MIN_TYPED_NAME; i++) {
    const typed = word(lettersBefore.slice(i));
    const matches = signaturesStartingWith(typed);
    if (matches.length) return { kind: 'name', typed, matches, anchor: lettersBefore[i].el };
  }
  return null;
}

function word(letters: MathQuillCursorContext['lettersBefore']): string {
  return letters.map((l) => l.ch).join('');
}
