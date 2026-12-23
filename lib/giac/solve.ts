// solve() in Giac: the command that asks for the roots, and how its answer is read.

import type { ComputeEngine, Expression, MathJsonExpression } from '@cortex-js/compute-engine';
import type { GiacAnswer, GiacFault } from './engine';
import type { NumberSystem } from '../modes';
import { toGiac, Untranslatable } from './toGiac';

/** A complex number, or a real one, whose `im` is 0. */
export type Complex = { re: number; im: number };

/**
 * A root: its value, and Giac's LaTeX for it if Giac found it symbolically
 * (−√2, π/4, ln 2) rather than numerically.
 */
export type Root = Complex & { latex: string | null };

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

/** What a solve found: the roots, in order (byValue), or a failure. */
export type Solution = { roots: Root[] } | Failed;

const FAULTS: Record<GiacFault, FailureReason> = { crash: 'too-large', stuck: 'timed-out', load: 'unavailable' };

// Numbers that agree to 10 significant digits, which is what a row shows, are the same.
const digits = (value: number) => Number(value.toPrecision(10));

/** Smallest first, by the real part and then the imaginary: −i, i, 2. */
export const byValue = (a: Complex, b: Complex) => digits(a.re) - digits(b.re) || a.im - b.im;

/**
 * The Giac commands that solve `equation` (the CE's MathJSON) for `variable`,
 * each to try where those before it find it unsolved; none if it can't be
 * written in Giac's syntax. Giac answers with each root in LaTeX, as it found
 * it (exact, or a decimal), then the roots' real parts, and their imaginary
 * parts, as decimals.
 */
export function solveCommands(equation: MathJsonExpression, variable: string, numbers: NumberSystem): string[] {
  // csolve finds the complex roots along with the real ones, but there are
  // equations only solve can do, over the reals: |x| = 1.
  const solvers = numbers === 'COMPLEX' ? ['csolve', 'solve'] : ['solve'];
  try {
    const { giac, name } = toGiac(equation, variable);
    return solvers.map((solver) => `(S->[map(S,r->latex(r)),map(evalf(S),re),map(evalf(S),im)])(${solver}(${giac},${name}))`);
  } catch (error) {
    if (error instanceof Untranslatable) return [];
    throw error;
  }
}

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
// A decimal in a root as Giac found it means its numeric solver found the root.
const DECIMAL = /\d\.\d|\de[+-]?\d/i;
// A part of a root, or a root, this much smaller than the rest is rounding.
const NOISE = 1e-10;

/**
 * Reads Giac's answer to a solve command: `[["-\sqrt{2}","\sqrt{2}"],[-1.414…,1.414…],[0,0]]`.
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
  const match = /^\[\[([^]*)\],\[([^[\]]*)\],\[([^[\]]*)\]\]$/.exec(text);
  if (!match) return { failed: 'unsolved' };
  const [, found, ...parts] = match;
  // Giac writes each root's LaTeX as a string, unescaped (LaTeX holds no
  // quote), and a negative number as \mathrm{-2}, which is no LaTeX for it.
  const forms = [...found.matchAll(/"([^"]*)"/g)].map(([, latex]) =>
    latex.replace(/\\mathrm\{(-?[\d.]+)\}/g, '{$1}').trim()
  );
  const [re, im] = parts.map((decimals) => (decimals.trim() ? decimals.split(',').map((part) => part.trim()) : []));
  const decimals = [...re, ...im];
  if (forms.length !== re.length || forms.length !== im.length || !decimals.every((part) => NUMBER.test(part))) {
    return { failed: 'unsolved' };
  }
  // A root past the largest double (0.25e346) has no value to show or use.
  if (!decimals.every((part) => Number.isFinite(Number(part)))) {
    return { failed: 'too-large' };
  }
  const roots = forms.map((latex, i) => ({
    ...withoutNoise({ re: Number(re[i]), im: Number(im[i]) }),
    latex: DECIMAL.test(latex) ? null : latex,
  }));
  return { roots: (roots.some((root) => root.latex === null) ? tidy(roots) : roots).sort(byValue) };
}

/** `value` with a part tiny next to `scale`, its own size if not given, as 0. */
function withoutNoise({ re, im }: Complex, scale = Math.hypot(re, im)): Complex {
  const [cleanRe, cleanIm] = [re, im].map((part) => (Math.abs(part) < scale * NOISE ? 0 : part));
  return { re: cleanRe, im: cleanIm };
}

/**
 * `root` as the CE's expression: Giac's LaTeX read by the CE, so an exact
 * root looks like any other exact result; or, where there's none, or the CE
 * reads it as some other value, its decimal.
 */
export function rootExpression(ce: ComputeEngine, { re, im, latex }: Root): Expression {
  if (latex !== null) {
    const root = ce.parse(latex);
    const read = root.isValid && !root.unknowns.length ? root.N() : null;
    if (read && Math.hypot(read.re - re, read.im - im) <= 1e-9 * Math.max(1, Math.hypot(re, im))) return root.evaluate();
  }
  return im === 0 ? ce.number(re) : ce.box(['Complex', re, im]);
}

// Giac's numeric solver leaves noise from rounding: in degrees,
// sin(x) + cos(x) = 1 gives 4.86e-13 for 0 and -359.999999999 for −360.
// A root tiny next to the largest is 0, and roots that agree to 10
// significant digits are one root, kept in its symbolic form if it has one.
// Symbolic roots are never noise.
function tidy(roots: Root[]): Root[] {
  const scale = Math.max(...roots.map(({ re, im }) => Math.hypot(re, im)));
  const kept = new Map<string, Root>();
  for (const root of roots) {
    const tidied = root.latex === null ? { ...root, ...withoutNoise(root, scale) } : root;
    const key = `${digits(tidied.re)} ${digits(tidied.im)}`;
    if (!kept.has(key) || tidied.latex !== null) kept.set(key, tidied);
  }
  return [...kept.values()];
}
