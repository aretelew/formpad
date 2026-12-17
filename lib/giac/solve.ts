// solve() in Giac: the command that asks for the roots, and how its answer is read.

import type { MathJsonExpression } from '@cortex-js/compute-engine';
import { toGiac, Untranslatable } from './toGiac';

/** What solve() shows: the real roots, or a failure. */
export type Solution = { roots: number[] } | { error: string };

/**
 * The Giac command that solves `equation` (the CE's MathJSON) for `variable`;
 * or null if it can't be written in Giac's syntax. Giac answers with the
 * roots twice: as it found them, exact or decimal, then as decimals.
 */
export function solveCommand(equation: MathJsonExpression, variable: string): string | null {
  try {
    const { giac, name } = toGiac(equation, variable);
    return `(S->[S,evalf(S)])(solve(${giac},${name}))`;
  } catch (error) {
    if (error instanceof Untranslatable) return null;
    throw error;
  }
}

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
// A decimal in Giac's exact answer means its numeric solver found the root.
const DECIMAL = /\d\.\d|\de[+-]?\d/i;

/**
 * Reads Giac's answer to solveCommand: `[list[-√2,√2],list[-1.414…,1.414…]]`.
 * Anything else is a failure: an error (`GIAC_ERROR: Unable to isolate
 * function floor`), or a root that isn't a number, such as `x` for x = x,
 * true of every x.
 */
export function readSolution(output: string): Solution {
  const text = output.trim();
  if (text.startsWith('GIAC_ERROR')) return { error: text.replace(/^GIAC_ERROR:\s*/, '') };
  // The decimals come last and hold no brackets, so the match can't misplace them.
  const match = /^\[([^]*),(?:list)?\[([^[\]]*)\]\]$/.exec(text);
  if (!match) return { error: `unexpected answer: ${text}` };
  const [, exact, decimals] = match;
  const roots = decimals.trim() ? decimals.split(',').map((root) => root.trim()) : [];
  if (!roots.every((root) => NUMBER.test(root))) return { error: `not a number: ${exact}` };
  const values = roots.map(Number).sort((a, b) => a - b);
  return { roots: DECIMAL.test(exact) ? tidy(values) : values };
}

// Giac's numeric solver leaves noise from rounding: in degrees,
// sin(x) + cos(x) = 1 gives 4.86e-13 for 0 and -359.999999999 for −360.
// A root tiny next to the largest is 0, and roots that agree to 10
// significant digits are one root. (Exact roots are never noise.)
function tidy(sorted: number[]): number[] {
  const scale = Math.max(...sorted.map(Math.abs));
  const snapped = sorted.map((root) => (Math.abs(root) < scale * 1e-10 ? 0 : root));
  return snapped.filter((root, i) => i === 0 || Number(root.toPrecision(10)) !== Number(snapped[i - 1].toPrecision(10)));
}
