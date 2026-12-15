// Input the evaluator would get wrong, so it isn't evaluated at all.
const HARD_PATTERNS = [
  // The CE sums an infinite series to a few digits only (Σ1/n² gives 1.64483, not 1.64493).
  /\\(?:sum|prod)_\{[^}]*\}\^\{[^}]*\\infty/,
  /\\begin\{cases\}/,
];

export function isKnownHard(latex: string): boolean {
  return HARD_PATTERNS.some((p) => p.test(latex));
}
