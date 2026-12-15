// Pasting text with a √ in it, as Desmos does: "√9" becomes a square root of 9,
// and a √ with nothing after it leaves the cursor inside an empty root.
//
// MathQuill writes pasted text as LaTeX, and reads √ as an empty `\sqrt{}` with
// the cursor after it, so "√9" came out as √ then 9 (a known issue noted at
// `LatexCmds['√']` in vendor/mathquill). ∞ already pastes as `\infty`.

import { scanParens } from './brackets';
import type { MathQuillField } from './loadMathQuill';

/** A single character that can be a root's operand: a letter (π, θ…) or ∞. */
const SYMBOL = /[A-Za-zα-ωΑ-Ω∞]/;
const NUMBER = /^[\d.]+/;

/**
 * `text` with each √ and the operand after it written as `\sqrt{…}`: a number,
 * a letter, a ( ) group or another root. A √ with no operand is an empty root.
 */
export function rootsToLatex(text: string): string {
  const closeOf = new Map(scanParens(text).pairs.map((pair) => [pair.open, pair.close]));
  let i = 0;

  // The LaTeX for text[start, end).
  const convert = (start: number, end: number): string => {
    let latex = '';
    for (i = start; i < end; ) {
      const ch = text[i++];
      latex += ch === '√' ? root(end) : ch;
    }
    return latex;
  };

  // The operand that starts at i, as LaTeX; '' if there is none.
  const operand = (end: number): string => {
    const number = NUMBER.exec(text.slice(i, end));
    if (number) {
      i += number[0].length;
      return number[0];
    }
    const ch = text[i];
    const close = closeOf.get(i);
    if (ch === '√') {
      i++;
      return root(end);
    }
    if (close !== undefined) {
      const inner = convert(i + 1, close);
      i = close + 1;
      return inner;
    }
    if (ch && SYMBOL.test(ch)) {
      i++;
      return ch;
    }
    return '';
  };

  const root = (end: number) => `\\sqrt{${operand(end)}}`;

  return convert(0, text.length);
}

/**
 * For MathQuill's `overridePaste`: writes pasted plain text that has a √ in it
 * and returns true, so MathQuill skips its own paste. False for any other
 * paste, including LaTeX, which MathQuill pastes well on its own.
 */
export function pasteRoots(field: Pick<MathQuillField, 'write' | 'cmd'>, event?: ClipboardEvent): boolean {
  const text = event?.clipboardData?.getData('text/plain') ?? '';
  if (!event || !text.includes('√') || /[\\{}]/.test(text)) return false;
  event.preventDefault();
  // Roots the text ends with are left empty with the cursor inside, as after
  // typing √: \sqrt as a command puts it there, nesting each in the last.
  const body = text.replace(/√+$/, '');
  if (body) field.write(rootsToLatex(body));
  for (let n = body.length; n < text.length; n++) field.cmd('\\sqrt');
  return true;
}
