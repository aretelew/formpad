// The calculator's LaTeX, as MathQuill and the keypad write it, turned into
// LaTeX the Compute Engine reads.

const REWRITES: [RegExp, string][] = [
  // Desmos's "a % of b" is a/100 · b.
  [/\\%\s*(?:\\operatorname\{of\}|of)/g, '\\%\\cdot '],
  // MathQuill writes ∫ with empty bounds even when it has none.
  [/\\int_\{\s*\}\^\{\s*\}/g, '\\int '],
  // The keypad writes lim as the letters "lim".
  [/(^|[^\\a-zA-Z])lim_/g, '$1\\lim_'],
];

// Signs that the row is still being typed: an empty placeholder (`x^{ }`, a
// bound of Σ), a derivative with no variable yet (d/d, ∂/∂), or an integral
// whose differential has no variable yet (a bare d at the end).
const UNFINISHED = [
  /\{\s*\}/,
  /\\frac\{(?:d|\\partial|d\^\{2\})\}\{(?:d|\\partial|d\^\{2\})\}/,
  /\\int.*(?<![a-zA-Z\\])d\s*$/,
];

/** The Compute Engine's LaTeX for `latex`, or null while it is still being typed. */
export function toComputeEngineLatex(latex: string): string | null {
  const rewritten = REWRITES.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), latex);
  return UNFINISHED.some((pattern) => pattern.test(rewritten)) ? null : rewritten;
}
