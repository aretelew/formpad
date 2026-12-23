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
import { canKeepExact, exactForm, hasDecimal, isQuick } from './exactForm';
import type { AnswerModes, NumberSystem } from './modes';
import { isStillTyping, toComputeEngineLatex } from './inputLatex';
import { remembered } from './remembered';

let _ce: ComputeEngine | null = null;
// For solve(): the engine has a setting of its own for the angle unit, but not for this.
let numberSystem: NumberSystem = 'REAL';

function getCE(): ComputeEngine {
  if (!_ce) {
    _ce = new ComputeEngine();
    extendEngine(_ce, () => numberSystem);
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

/** A value `ans` or a variable stands for: exact (1/3, ln 5, as MathJSON) where it can be, whether or not its row shows it so. */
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
export type Evaluate = (latex: string, modes: AnswerModes, variables: Variables) => Answer;

/** How long to spend on an exact result, and then, if that ran out, on a decimal, in ms. */
export type Limits = { exact: number; decimal: number };

const isTimeout = (error: unknown) => error instanceof CancellationError && error.cause === 'timeout';

/**
 * Evaluates `latex`. Returns 'Undefined' for a valid expression with no
 * value (1/0), or none in the number system it is evaluated in (√−1);
 * 'Unfinished' for one still being typed (`2+`, `x^{ }`, `\operatorname{nCr}`
 * without its arguments: see isStillTyping); and null for one no further
 * typing could make readable (`2+*3`, `2)`) or a function that failed. 'Pending' is a solve still waiting for Giac: evaluate again
 * once it answers (subscribeToGiac). `{ failed }` is a solve that found no
 * roots, and why.
 */
export function evaluateLatex(latex: string, modes: AnswerModes, variables?: Variables): Answer;
/**
 * The same, giving up past `limits` with 'TimedOut'. An exact result that
 * takes too long (a long sum of fractions) gives way to the decimal, which is
 * often quick.
 */
export function evaluateLatex(latex: string, modes: AnswerModes, variables: Variables, limits: Limits): Answer | 'TimedOut';
export function evaluateLatex(
  latex: string,
  modes: AnswerModes,
  variables: Variables = {},
  limits: Limits | null = null,
): Answer | 'TimedOut' {
  try {
    return compute(latex, modes, variables, limits);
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
    return ce.withTimeLimit(limits.decimal, () => expr.N());
  }
}

// What rounding leaves of a part that is really 0, as a share of the number:
// (−1)^0.2 to the fifth is −1 and 10^−16 of i.
const ROUNDING = 1e-14;

/** A number as a row can show it: its LaTeX in decimals and in its exact form, if it has one. */
type NumberForms = { decimal: string; exact: string | null; value: Value; isReal: boolean };

/**
 * `expr` in decimals, worked out to many more digits than are shown, as steps
 * on the way may lose some: cos(e^100) loses 43. It is 0 where rounding is all
 * it comes to: ln 6−ln 2−ln 3 is −7×10^−21 at the CE's own 21 digits, and
 * shrinks with every digit more, unlike a number that is only small. What
 * grows instead is divided by such a 0, and has no value.
 */
function preciseDecimal(expr: Expression): Expression {
  const ce = getCE();
  const [rough, fine] = [50, 100].map((digits) => ce.function('N', [expr, digits]).evaluate());
  const [roughSize, fineSize] = [rough, fine].map(({ re, im }) => Math.hypot(re, im));
  // Too big or too small for a JavaScript number, as e^−1000 is: no telling.
  if (fineSize === 0 || !isFinite(roughSize)) return fine;
  // At 50 digits the rounding may happen to leave nothing.
  const growth = fineSize / (roughSize || 1e-50);
  if (growth < 1e-5) return ce.Zero;
  return growth > 1e5 && roughSize > 0 ? ce.NaN : fine;
}

/** The forms of a number, real or complex, from its exact value and its decimal one; null for anything else, or ∞. */
function numberForms(exact: Expression, decimal: Expression): NumberForms | null {
  if (!isFinite(decimal.re) || !isFinite(decimal.im)) return null;
  const ce = getCE();
  const least = Math.hypot(decimal.re, decimal.im) * ROUNDING;
  const [re, im] = [decimal.re, decimal.im].map((part) => (Math.abs(part) < least ? 0 : part));
  // Its value where it has no exact form to show: exact, unless that would
  // bring back rounding the decimal is free of, in a part that is really 0 or
  // a number that is that decimal (tan 20° tan 70° is 1).
  const unshown = (): Value => {
    const rounded: Value = im === 0 ? re : ['Complex', re, im];
    if (re !== decimal.re || im !== decimal.im || !canKeepExact(exact)) return rounded;
    return preciseDecimal(ce.function('Subtract', [exact, ce.box(rounded)])).is(0) ? rounded : exact.json;
  };
  if (im === 0) {
    const form = exactForm(exact);
    return { decimal: formatNumber(re), exact: form && toKatexLatex(form), value: form ? exact.json : unshown(), isReal: true };
  }

  // The imaginary part is the real part of z/i: asked for its Imaginary, the
  // CE leaves √−8 as it is, but divides it by i to 2√2.
  const realPart = (z: Expression) => ce.function('Real', [z]).evaluate();
  const exactIm = realPart(ce.function('Divide', [exact, ce.I]).evaluate());
  const reForm = exactForm(realPart(exact));
  let imForm = exactForm(exactIm);
  if (imForm && exactIm.operator === 'Add') imForm = `\\left(${imForm}\\right)`;
  const isExact = reForm !== null || imForm !== null;
  return {
    decimal: complexLatex(formatNumber(re), formatNumber(im)),
    exact: isExact ? complexLatex(reForm ?? formatNumber(re), imForm ?? formatNumber(im)) : null,
    value: isExact ? exact.json : unshown(),
    isReal: false,
  };
}

/** `expr` with the values of the variables it uses. */
function withValues(expr: Expression, variables: Variables): Expression {
  const known = expr.unknowns.filter((name) => name in variables);
  if (!known.length) return expr;
  // With other letters left, the result is a formula, and shows its values as
  // their own rows do: 1.609x for ax, not ln(5)x.
  const isFormula = known.length < expr.unknowns.length;
  const valueOf = (name: string) => {
    const value = getCE().box(variables[name]);
    return isFormula ? asShown(value) : value;
  };
  return expr.subs(Object.fromEntries(known.map((name) => [name, valueOf(name)])));
}

/** `value` exact only where it has an exact form to show, else rounded. */
function asShown(value: Expression): Expression {
  const decimal = value.N();
  const isShownExact = numberForms(value, decimal)?.exact !== null;
  return isShownExact ? value : getCE().box(['Complex', decimal.re, decimal.im]);
}

/** a+bi, from the LaTeX of a and b: 2i for 0 and 2, 3−i for 3 and −1. */
function complexLatex(a: string, b: string): string {
  const imaginary = `${b.replace(/^(-?)1$/, '$1')}\\imaginaryI`;
  const sign = b.startsWith('-') ? '' : '+';
  return toKatexLatex(a === '0' ? imaginary : `${a}${sign}${imaginary}`);
}

function compute(latex: string, { angle, numbers }: AnswerModes, variables: Variables, limits: Limits | null): Answer {
  if (isStillTyping(latex)) return 'Unfinished';
  const ce = getCE();

  ce.angularUnit = angle === 'DEG' ? 'deg' : 'rad';
  numberSystem = numbers;

  const parsed = parse(latex);
  if (!parsed.isValid) return readableOnceFinished(latex) ? 'Unfinished' : null;
  const expr = withValues(parsed, variables);

  // The CE evaluates exactly (1/2 + 1/3 is 5/6); a closed result is also
  // approximated. A symbolic one stays exact: N() would show √(2x) as 1.414√x.
  const evaluated = evaluateExactly(ce, expr, limits);
  // What a typed decimal is in comes out rounded: only `expr` still has it all.
  const unrounded = hasDecimal(evaluated.json) ? expr : evaluated;
  const precise = isQuick(unrounded) ? preciseDecimal(unrounded) : null;
  const exact = precise?.is(0) ? ce.Zero : evaluated;
  // A solve, wherever it sits in the expression, waiting for Giac or failed.
  const solve = solveStatus(exact.errors);
  if (solve === 'pending') return 'Pending';
  if (solve) return { failed: solve };
  // Any other function that failed.
  if (!exact.isValid) return null;

  // A list of numbers, such as solve's roots: [2, −2]. (Not approximated
  // whole: a solve's variable counts as an unknown of the row.)
  if (isFunction(exact) && exact.operator === 'List') {
    const items = exact.ops.map((item) => numberForms(item, item.N())).filter((item) => item !== null);
    if (items.length === exact.ops.length) {
      if (numbers === 'REAL' && !items.every((item) => item.isReal)) return 'Undefined';
      const list = (forms: string[]) => `\\left[${forms.join(',\\ ')}\\right]`;
      return {
        display: list(items.map((item) => item.decimal)),
        exact: items.some((item) => item.exact) ? list(items.map((item) => item.exact ?? item.decimal)) : null,
        value: null,
      };
    }
  }

  const result = expr.unknowns.length ? exact : precise ?? exact.N();
  // A function may only fail once its arguments are decimals: floor(ln −5).
  if (!result.isValid) return null;
  const number = numberForms(exact, result);
  if (number) {
    if (numbers === 'REAL' && !number.isReal) return 'Undefined';
    // The row already written as its exact form (1/2, π^2) shows its decimal.
    const restated = number.exact !== null && number.exact === toKatexLatex(parse(latex, { form: 'raw' }).latex);
    return { display: number.decimal, exact: restated ? null : number.exact, value: number.value };
  }

  // ∞, or not a number at all.
  if (typeof result.valueOf() === 'number') return 'Undefined';

  // For non-numeric results (symbolic), return the LaTeX representation
  const latex_out = toKatexLatex(result.latex);
  if (latex_out && latex_out !== 'Undefined' && latex_out !== 'NaN' && !latex_out.includes('infty')) {
    return { display: latex_out, exact: null, value: null };
  }

  return 'Undefined';
}
