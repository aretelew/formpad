// The calculator's LaTeX, as MathQuill and the keypad write it: whether the
// row is still being typed, and the LaTeX the Compute Engine reads for it.

import { isUnfinishedCall } from './functionHints';

const REWRITES: [RegExp, string][] = [
  // Desmos's "a % of b" is a/100 · b.
  [/\\%\s*(?:\\operatorname\{of\}|of)/g, '\\%\\cdot '],
  // MathQuill writes ∫ with empty bounds even when it has none.
  [/\\int_\{\s*\}\^\{\s*\}/g, '\\int '],
  // The keypad writes lim as the letters "lim".
  [/(^|[^\\a-zA-Z])lim_/g, '$1\\lim_'],
];

/** `latex` in the form the Compute Engine reads. */
export function toComputeEngineLatex(latex: string): string {
  return REWRITES.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), latex);
}

// Input the CE would accept, wrongly: an empty placeholder (`x^{ }` reads as
// x), a derivative with no variable yet (d/d reads as 1), or an integral whose
// differential has no variable yet (`\int x\,d` integrates over d). Checked
// after the rewrites, which drop ∫'s empty bounds.
const UNFINISHED = [
  /\{\s*\}/,
  /\\frac\{(?:d|\\partial|d\^\{2\})\}\{(?:d|\\partial|d\^\{2\})\}/,
  /\\int.*(?<![a-zA-Z\\])d\s*$/,
];

/** The row is still being typed, so it has no result yet. */
export function isStillTyping(latex: string): boolean {
  if (isUnfinishedCall(latex)) return true;
  const ceLatex = toComputeEngineLatex(latex);
  return UNFINISHED.some((pattern) => pattern.test(ceLatex));
}
