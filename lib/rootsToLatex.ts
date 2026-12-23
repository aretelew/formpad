// Pasted text with a √ in it, read as Desmos does: "√9" is a square root of 9.
//
// MathQuill writes pasted text as LaTeX, and reads √ as an empty `\sqrt{}` with
// the cursor after it, so "√9" came out as √ then 9 (a known issue noted at
// `LatexCmds['√']` in vendor/mathquill). ∞ already pastes as `\infty`.

import { scanParens } from './brackets';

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
