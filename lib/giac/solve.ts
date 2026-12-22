// solve() in Giac: the command that asks for the roots, and how its answer is read.

import type { ComputeEngine, Expression, MathJsonExpression } from '@cortex-js/compute-engine';
import type { GiacAnswer, GiacFault } from './engine';
import { toGiac, Untranslatable } from './toGiac';

/**
 * A root: its value, and Giac's LaTeX for it if Giac found it symbolically
 * (−√2, π/4, ln 2) rather than numerically.
 */
export type Root = { value: number; latex: string | null };

/**
 * Why a row has no result, to tell the user. A solve can fail for each; any
 * other row can be too large, take too long, or have nothing to evaluate it:
 * - 'too-large': Giac crashed on it, which in practice is its numbers being
 *   past what Giac can write out (an integer of ~25,000 digits); or a root
 *   is past the largest double (10^308).
 * - 'timed-out': Giac gave up after its timeout, or got stuck.
 * - 'unavailable': Giac couldn't be loaded.
 * - 'unsolved': Giac, or the CE, found no roots it could give as numbers.
 */
export const SOLVE_FAILURES = ['too-large', 'timed-out', 'unavailable', 'unsolved'] as const;
export type FailureReason = (typeof SOLVE_FAILURES)[number];

/** A solve that gave no roots, and why. */
export type Failed = { failed: FailureReason };

/** What solve() shows: the real roots, smallest first, or a failure. */
export type Solution = { roots: Root[] } | Failed;

const FAULTS: Record<GiacFault, FailureReason> = { crash: 'too-large', stuck: 'timed-out', load: 'unavailable' };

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
 * Anything else is a failure, with why: no answer (GiacFault), an error
 * (`GIAC_ERROR: Unable to isolate function floor`; `User interrupt` past
 * Giac's timeout), a root that isn't a number, such as `x` for x = x, true
 * of every x, or a root past the largest double, which fails the solve
 * rather than leave out a root.
 */
export function readSolution(answer: GiacAnswer): Solution {
  if ('fault' in answer) return { failed: FAULTS[answer.fault] };
  const text = answer.output.trim();
  if (text.startsWith('GIAC_ERROR')) return { failed: /user interrupt/i.test(text) ? 'timed-out' : 'unsolved' };
  // The decimals come last and hold no brackets, so the match can't misplace them.
  const match = /^\[\[([^]*)\],(?:list)?\[([^[\]]*)\]\]$/.exec(text);
  if (!match) return { failed: 'unsolved' };
  const [, found, decimals] = match;
  // Giac writes each root's LaTeX as a string, unescaped (LaTeX holds no
  // quote), and a negative number as \mathrm{-2}, which is no LaTeX for it.
  const forms = [...found.matchAll(/"([^"]*)"/g)].map(([, latex]) =>
    latex.replace(/\\mathrm\{(-?[\d.]+)\}/g, '{$1}').trim()
  );
  const values = decimals.trim() ? decimals.split(',').map((root) => root.trim()) : [];
  if (forms.length !== values.length || !values.every((value) => NUMBER.test(value))) {
    return { failed: 'unsolved' };
  }
  // A root past the largest double (0.25e346) has no value to show or use.
  if (!values.every((value) => Number.isFinite(Number(value)))) {
    return { failed: 'too-large' };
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
