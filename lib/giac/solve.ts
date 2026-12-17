// solve() in Giac: the command that asks for the roots, and how its answer is read.

import type { ComputeEngine, Expression, MathJsonExpression } from '@cortex-js/compute-engine';
import { toGiac, Untranslatable } from './toGiac';

/**
 * A root: its value, and Giac's LaTeX for it if Giac found it symbolically
 * (−√2, π/4, ln 2) rather than numerically.
 */
export type Root = { value: number; latex: string | null };

/** What solve() shows: the real roots, smallest first, or a failure. */
export type Solution = { roots: Root[] } | { error: string };

/**
 * The Giac command that solves `equation` (the CE's MathJSON) for `variable`;
 * or null if it can't be written in Giac's syntax. Giac answers with each
 * root in LaTeX, as it found it (exact, or a decimal), then the roots as
 * decimals.
 */
export function solveCommand(equation: MathJsonExpression, variable: string): string | null {
  try {
    const { giac, name } = toGiac(equation, variable);
    return `(S->[map(S,r->latex(r)),evalf(S)])(solve(${giac},${name}))`;
  } catch (error) {
    if (error instanceof Untranslatable) return null;
    throw error;
  }
}

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
// A decimal in a root as Giac found it means its numeric solver found the root.
const DECIMAL = /\d\.\d|\de[+-]?\d/i;

/**
 * Reads Giac's answer to solveCommand: `[["-\sqrt{2}","\sqrt{2}"],list[-1.414…,1.414…]]`.
 * Anything else is a failure: an error (`GIAC_ERROR: Unable to isolate
 * function floor`), or a root that isn't a number, such as `x` for x = x,
 * true of every x.
 */
export function readSolution(output: string): Solution {
  const text = output.trim();
  if (text.startsWith('GIAC_ERROR')) return { error: text.replace(/^GIAC_ERROR:\s*/, '') };
  // The decimals come last and hold no brackets, so the match can't misplace them.
  const match = /^\[\[([^]*)\],(?:list)?\[([^[\]]*)\]\]$/.exec(text);
  if (!match) return { error: `unexpected answer: ${text}` };
  const [, found, decimals] = match;
  // Giac writes each root's LaTeX as a string, unescaped (LaTeX holds no
  // quote), and a negative number as \mathrm{-2}, which is no LaTeX for it.
  const forms = [...found.matchAll(/"([^"]*)"/g)].map(([, latex]) =>
    latex.replace(/\\mathrm\{(-?[\d.]+)\}/g, '{$1}').trim()
  );
  const values = decimals.trim() ? decimals.split(',').map((root) => root.trim()) : [];
  if (forms.length !== values.length || !values.every((value) => NUMBER.test(value))) {
    return { error: `not a number: ${found}` };
  }
  const roots = values
    .map((value, i) => ({ value: Number(value), latex: DECIMAL.test(forms[i]) ? null : forms[i] }))
    .sort((a, b) => a.value - b.value);
  return { roots: roots.some((root) => root.latex === null) ? tidy(roots) : roots };
}

/**
 * `root` as the CE's expression: Giac's LaTeX read by the CE, so an exact
 * root looks like any other exact result; or, where there's none, or the CE
 * reads it as some other value, its decimal.
 */
export function rootExpression(ce: ComputeEngine, { value, latex }: Root): Expression {
  if (latex !== null) {
    const root = ce.parse(latex);
    const read = root.isValid && !root.unknowns.length ? root.N().valueOf() : null;
    if (typeof read === 'number' && Math.abs(read - value) <= 1e-9 * Math.max(1, Math.abs(value))) return root.evaluate();
  }
  return ce.number(value);
}

// Giac's numeric solver leaves noise from rounding: in degrees,
// sin(x) + cos(x) = 1 gives 4.86e-13 for 0 and -359.999999999 for −360.
// A root tiny next to the largest is 0, and roots that agree to 10
// significant digits are one root, kept in its symbolic form if it has one.
// Symbolic roots are never noise.
function tidy(sorted: Root[]): Root[] {
  const scale = Math.max(...sorted.map((root) => Math.abs(root.value)));
  const digits = (root: Root) => Number(root.value.toPrecision(10));
  const kept: Root[] = [];
  for (const root of sorted) {
    const tidied = root.latex === null && Math.abs(root.value) < scale * 1e-10 ? { ...root, value: 0 } : root;
    const last = kept.at(-1);
    if (!last || digits(last) !== digits(tidied)) kept.push(tidied);
    else if (last.latex === null && tidied.latex !== null) kept[kept.length - 1] = tidied;
  }
  return kept;
}
