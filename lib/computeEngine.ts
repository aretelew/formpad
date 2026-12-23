import {
  CancellationError,
  ComputeEngine,
  isFunction,
  isSymbol,
  type Expression,
  type MathJsonExpression,
} from '@cortex-js/compute-engine';
import { extendEngine, solveStatus } from './engineFunctions';
import type { Failed } from './giac/solve';
import { exactForm } from './exactForm';
import type { AngleMode } from './modes';
import { isStillTyping, toComputeEngineLatex } from './inputLatex';
import { compiledSum } from './longSums';
import { remembered } from './remembered';

let _ce: ComputeEngine | null = null;

function getCE(): ComputeEngine {
  if (!_ce) {
    _ce = new ComputeEngine();
    extendEngine(_ce);
  }
  return _ce;
}

// Numbers are shown as Desmos shows them: up to 10 significant digits, and
// "a×10^b" (mantissa up to 9 digits) at or above 10^9 or below 10^-3, where
// printing every digit would suggest precision the double doesn't have.
export function formatNumber(value: number): string {
  // Round first, so 999999999.99 counts as the 1×10^9 it prints as.
  const rounded = Number(value.toPrecision(10));
  if (rounded === 0) return '0';
  const abs = Math.abs(rounded);
  if (abs >= 1e9 || abs < 1e-3) {
    const [mantissa, exponent] = value.toExponential(8).split('e');
    return `${parseFloat(mantissa)}\\times10^{${Number(exponent)}}`;
  }
  return String(rounded);
}

export type Evaluation = {
  /** LaTeX to show after "=", in decimals. */
  display: string;
  /**
   * LaTeX to show in exact mode (5/6, 2√2), where it differs from `display`;
   * null where the result has no simple exact form (sin 1) or the row
   * already is that form (1/2, π), which the decimal says more about.
   */
  exact: string | null;
  /** The value, for `ans` and variables; null for a symbolic result. */
  value: Value | null;
};

/** A value `ans` or a variable stands for: exact (1/3, as MathJSON) where it has a simple exact form. */
export type Value = MathJsonExpression;

/** Values to substitute, keyed by the CE's symbol name (`a`, `x_1`, `ans`). */
export type Variables = Record<string, Value>;

/** The symbol `latex` names, if it is free to define: `x_{1}` → `x_1`, but not `e` or `\pi`. */
export const symbolName = remembered((latex: string): string | null => {
  const expr = getCE().parse(latex);
  return isSymbol(expr) && expr.unknowns.includes(expr.symbol) ? expr.symbol : null;
});

/** The CE's names for the variables `latex` uses, `ans` included; none if it can't be read (yet). */
export const unknownsOf = remembered((latex: string): readonly string[] => {
  try {
    const expr = parse(latex);
    return !isStillTyping(latex) && expr.isValid ? expr.unknowns : [];
  } catch {
    return [];
  }
});

// Compute Engine serializes some constants with its own commands, which KaTeX
// rejects. The space keeps a preceding command intact (`\pi e`, not `\pie`).
const CE_LATEX_COMMANDS: [RegExp, string][] = [
  [/\\exponentialE(?![a-zA-Z])/g, 'e'],
  [/\\imaginaryI(?![a-zA-Z])/g, 'i'],
];

function toKatexLatex(latex: string): string {
  return CE_LATEX_COMMANDS.reduce(
    (out, [pattern, symbol]) =>
      out.replace(pattern, (_, offset: number) => (/[a-zA-Z]$/.test(out.slice(0, offset)) ? ' ' : '') + symbol),
    latex
  );
}

// Every read of the user's LaTeX goes through the same rewrites.
function parse(latex: string, options?: { form: 'raw' }): Expression {
  return getCE().parse(toComputeEngineLatex(latex), options);
}

// Unreadable `latex` that a number at the end would make readable is only
// unfinished: `2+`, `x=`. Empty slots are isStillTyping's to catch.
function readableOnceFinished(latex: string): boolean {
  return parse(`${latex}1`).isValid;
}

/** What evaluating an expression can give: see evaluateLatex. */
export type Answer = Evaluation | Failed | 'Undefined' | 'Unfinished' | 'Pending' | null;

/** Evaluates `latex`, with the values of the variables it may use. */
export type Evaluate = (latex: string, angle: AngleMode, variables: Variables) => Answer;

/** How long to spend on an exact result, and then, if that ran out, on a decimal, in ms. */
export type Limits = { exact: number; decimal: number };

const isTimeout = (error: unknown) => error instanceof CancellationError && error.cause === 'timeout';

/**
 * Evaluates `latex`. Returns 'Undefined' for a valid expression with no
 * value (1/0); 'Unfinished' for one still being typed (`2+`, `x^{ }`,
 * `\operatorname{nCr}` without its arguments: see isStillTyping); and null
 * for one no further typing could make readable (`2+*3`, `2)`) or a function
 * that failed. 'Pending' is a solve still waiting for Giac: evaluate again
 * once it answers (subscribeToGiac). `{ failed }` is a solve that found no
 * roots, and why.
 */
export function evaluateLatex(latex: string, angle: AngleMode, variables?: Variables): Answer;
/**
 * The same, giving up past `limits` with 'TimedOut'. An exact result that
 * takes too long (a long sum of fractions) gives way to the decimal, which is
 * often quick.
 */
export function evaluateLatex(latex: string, angle: AngleMode, variables: Variables, limits: Limits): Answer | 'TimedOut';
export function evaluateLatex(
  latex: string,
  angle: AngleMode,
  variables: Variables = {},
  limits: Limits | null = null,
): Answer | 'TimedOut' {
  try {
    return compute(latex, angle, variables, limits);
  } catch (error) {
    return isTimeout(error) ? 'TimedOut' : null;
  }
}

function evaluateExactly(ce: ComputeEngine, expr: Expression, limits: Limits | null): Expression {
  if (!limits) return expr.evaluate();
  // A symbolic result has no decimal to fall back on: it gets all the time.
  const symbolic = expr.unknowns.length > 0;
  try {
    return ce.withTimeLimit(limits.exact + (symbolic ? limits.decimal : 0), () => expr.evaluate());
  } catch (error) {
    if (symbolic || !isTimeout(error)) throw error;
    return ce.withTimeLimit(limits.decimal, () => compiledSum(ce, expr) ?? expr.N());
  }
}

function compute(latex: string, angle: AngleMode, variables: Variables, limits: Limits | null): Answer {
  if (isStillTyping(latex)) return 'Unfinished';
  const ce = getCE();

  ce.angularUnit = angle === 'DEG' ? 'deg' : 'rad';

  let expr = parse(latex);
  if (!expr.isValid) return readableOnceFinished(latex) ? 'Unfinished' : null;
  const known = Object.keys(variables).filter((name) => expr.unknowns.includes(name));
  if (known.length) expr = expr.subs(Object.fromEntries(known.map((name) => [name, ce.box(variables[name])])));

  // The CE evaluates exactly (1/2 + 1/3 is 5/6); a closed result is also
  // approximated. A symbolic one stays exact: N() would show √(2x) as 1.414√x.
  const exact = evaluateExactly(ce, expr, limits);
  // A solve, wherever it sits in the expression, waiting for Giac or failed.
  const solve = solveStatus(exact.errors);
  if (solve === 'pending') return 'Pending';
  if (solve) return { failed: solve };
  // Any other function that failed.
  if (!exact.isValid) return null;

  // A list of numbers, such as solve's roots: [2, −2]. (Not approximated
  // whole: a solve's variable counts as an unknown of the row.)
  if (isFunction(exact) && exact.operator === 'List') {
    const values = exact.ops.map((item) => item.N().valueOf());
    if (values.every((value): value is number => typeof value === 'number' && isFinite(value))) {
      const forms = exact.ops.map(exactForm);
      const list = (items: string[]) => `\\left[${items.join(',\\ ')}\\right]`;
      return {
        display: list(values.map(formatNumber)),
        exact: forms.some(Boolean) ? list(forms.map((form, i) => toKatexLatex(form ?? formatNumber(values[i])))) : null,
        value: null,
      };
    }
  }

  const result = expr.unknowns.length ? exact : exact.N();
  const val = result.valueOf();
  if (typeof val === 'number') {
    if (!isFinite(val)) return 'Undefined';
    const form = exactForm(exact);
    // The row already written as its exact form (1/2, π^2) shows its decimal.
    const restated = form !== null && form === parse(latex, { form: 'raw' }).latex;
    return {
      display: formatNumber(val),
      exact: form && !restated ? toKatexLatex(form) : null,
      value: form ? exact.json : val,
    };
  }

  // Like Desmos with complex mode off (its default): no real value, no result.
  if (!expr.unknowns.length && typeof result.im === 'number' && result.im !== 0) return 'Undefined';

  // For non-numeric results (symbolic), return the LaTeX representation
  const latex_out = toKatexLatex(result.latex);
  if (latex_out && latex_out !== 'Undefined' && latex_out !== 'NaN' && !latex_out.includes('infty')) {
    return { display: latex_out, exact: null, value: null };
  }

  return 'Undefined';
}
