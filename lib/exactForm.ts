// Which exact results are worth showing in place of a decimal.

import type { Expression, MathJsonExpression } from '@cortex-js/compute-engine';

// An exact form is shown when it is built from integers, fractions, roots,
// powers, π and e (5/6, 2√2, (1+√5)/2, π/4), as a TI calculator shows them.
// Anything else (ln 2, sin 1, a decimal typed in) is shown as a decimal:
// writing it back unevaluated says nothing the row didn't.
const OPERATORS = new Set(['Add', 'Subtract', 'Negate', 'Multiply', 'Divide', 'Rational', 'Sqrt', 'Root', 'Power']);
const CONSTANTS = new Set(['Pi', 'ExponentialE']);

// Past this many numbers and constants, the decimal is easier to read.
const MAX_LEAVES = 8;

/**
 * The LaTeX of `value`'s exact form, if it has one worth showing; else null.
 * An integer has none: its decimal is already exact.
 */
export function exactForm(value: Expression): string | null {
  const json = value.json;
  if (typeof json === 'number' || (typeof json === 'object' && 'num' in json)) return null;
  const leaves = countLeaves(json);
  return leaves !== null && leaves <= MAX_LEAVES ? value.latex : null;
}

// The numbers and constants in `json`; null if it holds anything else.
function countLeaves(json: MathJsonExpression): number | null {
  if (typeof json === 'number') return Number.isInteger(json) ? 1 : null;
  if (typeof json === 'string') return CONSTANTS.has(json) ? 1 : null;
  if (!Array.isArray(json)) {
    return 'num' in json && /^-?\d+$/.test(json.num) ? 1 : null;
  }
  const [op, ...args] = json;
  if (typeof op !== 'string' || !OPERATORS.has(op)) return null;
  let leaves = 0;
  for (const arg of args) {
    const count = countLeaves(arg);
    if (count === null) return null;
    leaves += count;
  }
  return leaves;
}
