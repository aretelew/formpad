// A row's LaTeX, as MathQuill writes it whether typed or from the keypad:
// whether the row is still being typed, and the LaTeX the Compute Engine
// reads for it.

import { isUnfinishedCall } from './functionHints';

const REWRITES: [RegExp, string][] = [
  // Desmos's "a % of b" is a/100 · b.
  [/\\%\s*(?:\\operatorname\{of\}|of)/g, '\\%\\cdot '],
  // The CE reads a number written right before % as a decimal (50% → 0.5),
  // which is never exact. In braces, % reaches the calculator's own percent
  // (lib/engineFunctions.ts), which divides by 100: 50% → 1/2.
  [/(?<![\d.])(\d+(?:\.\d*)?|\.\d+)\\%/g, '{$1}\\%'],
  // A ∫ whose bounds were left empty is indefinite.
  [/\\int_\{\s*\}\^\{\s*\}/g, '\\int '],
  // The CE's name for a matrix's trace.
  [/\\operatorname\{trace\}/g, '\\operatorname{tr}'],
];

/**
 * LaTeX from outside the editor, as the editor writes it now. Sheets saved
 * before lim was a command have it as the letters "lim", as pasted text can.
 */
export function upgradeLatex(latex: string): string {
  return latex.replace(/(^|[^\\a-zA-Z])lim_/g, '$1\\lim_');
}

/** `latex` in the form the Compute Engine reads. */
export function toComputeEngineLatex(latex: string): string {
  return REWRITES.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), latex);
}

// A slot still empty, which the CE might even accept, wrongly: an empty
// placeholder (`x^{ }` reads as x) or brackets (`\sin\left(\right)`), a
// derivative of any order with no variable yet (d/d reads as 1), an integral
// whose differential has no variable yet (`\int x\,d` integrates over d), a side
// of a limit's arrow, or a cell of a matrix. Checked after the rewrites, which
// drop ∫'s empty bounds.
const BARE_DIFFERENTIAL = String.raw`(?:d|\\partial)(?:\^\{[^{}]*\})?`; // d, ∂ or dⁿ
const UNFINISHED = [
  /\{\s*\}/,
  /\\left(?:\(|\[|\|)\s*\\right(?:\)|\]|\|)/,
  new RegExp(String.raw`\\frac\{${BARE_DIFFERENTIAL}\}\{${BARE_DIFFERENTIAL}\}`),
  /\\int.*(?<![a-zA-Z\\])d\s*$/,
  /\\lim_\{\s*\\to|\\to\s*\}/,
  /(?:\\begin\{bmatrix\}|&|\\\\)\s*(?=&|\\\\|\\end)/,
];

/** The row is still being typed, so it has no result yet. */
export function isStillTyping(latex: string): boolean {
  if (isUnfinishedCall(latex)) return true;
  const ceLatex = toComputeEngineLatex(latex);
  return UNFINISHED.some((pattern) => pattern.test(ceLatex));
}
