// Pasting text with a √ in it, as Desmos does: "√9" becomes a square root of 9,
// and a √ with nothing after it leaves the cursor inside an empty root.
//
// MathQuill writes pasted text as LaTeX, and reads √ as an empty `\sqrt{}` with
// the cursor after it, so "√9" came out as √ then 9 (a known issue noted at
// `LatexCmds['√']` in vendor/mathquill). ∞ already pastes as `\infty`.

import type { MathQuillField } from './loadMathQuill';

/** A single character that can be a root's operand: a letter (π, θ…) or ∞. */
const SYMBOL = /[A-Za-zα-ωΑ-Ω∞]/;
const NUMBER = /^[\d.]+/;

export interface PastedRoots {
  latex: string;
  /**
   * The ← presses that put the cursor inside the empty root the text ends with
   * ("√", "2√√"), as after typing √; 0 when it ends in anything else.
   */
  leftsIntoEmptyRoot: number;
}

/**
 * The LaTeX to write for pasted plain text that has a √ in it, each √ taking the
 * operand after it (a number, a letter, a ( ) group or another root). Null for
 * text MathQuill pastes well on its own: text with no √, or LaTeX.
 */
export function pastedRootsToLatex(text: string): PastedRoots | null {
  if (!text.includes('√') || /[\\{}]/.test(text)) return null;
  const latex = rootsToLatex(text);
  // Each } closes a root the cursor has to step into.
  const leftsIntoEmptyRoot = /\\sqrt\{(\}+)$/.exec(latex)?.[1].length ?? 0;
  return { latex, leftsIntoEmptyRoot };
}

/** `text` with each √ and the operand after it written as `\sqrt{…}`. */
function rootsToLatex(text: string): string {
  let i = 0;

  /** The operand that starts at i, as LaTeX, or null if there is none. */
  const operand = (): string | null => {
    const rest = text.slice(i);
    const number = NUMBER.exec(rest);
    if (number) {
      i += number[0].length;
      return number[0];
    }
    if (rest[0] === '√') {
      i += 1;
      return root();
    }
    if (rest[0] === '(') {
      const close = matchingParen(text, i);
      if (close === -1) return null;
      const inner = rootsToLatex(text.slice(i + 1, close));
      i = close + 1;
      return inner;
    }
    if (rest[0] && SYMBOL.test(rest[0])) {
      i += 1;
      return rest[0];
    }
    return null;
  };

  const root = () => `\\sqrt{${operand() ?? ''}}`;

  let latex = '';
  while (i < text.length) {
    const ch = text[i++];
    latex += ch === '√' ? root() : ch;
  }
  return latex;
}

/** The index of the ) that closes the ( at `open`, or -1. */
function matchingParen(text: string, open: number): number {
  let depth = 0;
  for (let j = open; j < text.length; j++) {
    if (text[j] === '(') depth++;
    else if (text[j] === ')' && --depth === 0) return j;
  }
  return -1;
}

/**
 * For MathQuill's `overridePaste`: writes pasted text that has a √ in it and
 * returns true, so MathQuill skips its own paste; false for any other paste.
 */
export function pasteRoots(
  field: Pick<MathQuillField, 'write' | 'keystroke'>,
  event: ClipboardEvent | undefined,
): boolean {
  const pasted = pastedRootsToLatex(event?.clipboardData?.getData('text/plain') ?? '');
  if (!event || !pasted) return false;
  event.preventDefault();
  field.write(pasted.latex);
  for (let n = 0; n < pasted.leftsIntoEmptyRoot; n++) field.keystroke('Left');
  return true;
}
