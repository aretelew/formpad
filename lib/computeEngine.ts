import {
  ComputeEngine,
  isFunction,
  isString,
  isSymbol,
  type Expression,
  type MathJsonExpression,
} from '@cortex-js/compute-engine';
import { extendEngine, PENDING } from './engineFunctions';
import { exactForm } from './exactForm';
import type { AngleMode } from './modes';
import { isStillTyping, toComputeEngineLatex } from './inputLatex';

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
export function symbolName(latex: string): string | null {
  const expr = getCE().parse(latex);
  return isSymbol(expr) && expr.unknowns.includes(expr.symbol) ? expr.symbol : null;
}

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

// A solve still waiting for Giac, wherever it sits in the expression.
function isPending(error: Expression): boolean {
  return isFunction(error) && isString(error.op1) && error.op1.string === PENDING;
}

// Unreadable `latex` that a number at the end would make readable is only
// unfinished: `2+`, `x=`. Empty slots are isStillTyping's to catch.
function readableOnceFinished(latex: string): boolean {
  return parse(`${latex}1`).isValid;
}

/**
 * Evaluates `latex`. Returns 'Undefined' for a valid expression with no
 * value (1/0); 'Unfinished' for one still being typed (`2+`, `x^{ }`,
 * `\operatorname{nCr}` without its arguments: see isStillTyping); and null
 * for one no further typing could make readable (`2+*3`, `2)`) or a function
 * that failed (a solve with no roots found). 'Pending' is a solve still
 * waiting for Giac: evaluate again once it answers (subscribeToGiac).
 */
export function evaluateLatex(
  latex: string,
  angle: AngleMode,
  variables: Variables = {},
): Evaluation | 'Undefined' | 'Unfinished' | 'Pending' | null {
  try {
    if (isStillTyping(latex)) return 'Unfinished';
    const ce = getCE();

    ce.angularUnit = angle === 'DEG' ? 'deg' : 'rad';

    let expr = parse(latex);
    if (!expr.isValid) return readableOnceFinished(latex) ? 'Unfinished' : null;
    const known = Object.keys(variables).filter((name) => expr.unknowns.includes(name));
    if (known.length) expr = expr.subs(Object.fromEntries(known.map((name) => [name, ce.box(variables[name])])));

    // The CE evaluates exactly (1/2 + 1/3 is 5/6); a closed result is also
    // approximated. A symbolic one stays exact: N() would show √(2x) as 1.414√x.
    const exact = expr.evaluate();
    if (exact.errors.some(isPending)) return 'Pending';
    // A function that failed, such as a solve the CE couldn't do.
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
  } catch {
    return null;
  }
}
