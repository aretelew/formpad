import {
  BigDecimal,
  CancellationError,
  ComputeEngine,
  isFunction,
  isSymbol,
  type Expression,
  type FunctionInterface,
  type MathJsonExpression,
} from '@cortex-js/compute-engine';
import { hasMisformedDerivative } from './derivativeForm';
import { extendEngine, solveStatus } from './engineFunctions';
import { canKeepExact, exactForm, hasDecimal, isKeptWhole, isQuick, ungrouped } from './exactForm';
import { missingParentheses } from './functionArguments';
import { matrixFailure, matrixLatex, matrixMisuse, matrixRows } from './matrices';
import type { AnswerModes, NumberSystem } from './modes';
import { distance, formatNumber, isFiniteNumber, isTooLarge, partsOf, shortenNumbers, sizeOf, toMathJson, withoutNoise } from './numbers';
import type { FailureReason } from './rows';
import { isStillTyping, toComputeEngineLatex } from './inputLatex';
import { compiledSum } from './longSums';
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

export type Evaluation = {
  /** LaTeX to show after "=", in decimals; '' for a statement (2=3), which has no value. */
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

// Letters the CE has functions of its own for (a derivative, a decimal), which
// a row can still give a value: it takes the letter's place (parseWith).
const ENGINE_LETTERS = ['D', 'N'];

/** The symbol `latex` names, if it is free to define: `x_{1}` → `x_1`, but not `e` or `\pi`. */
export const symbolName = remembered((latex: string): string | null => {
  const expr = getCE().parse(latex);
  if (!isSymbol(expr)) return null;
  return expr.unknowns.includes(expr.symbol) || ENGINE_LETTERS.includes(expr.symbol) ? expr.symbol : null;
});

/**
 * The CE's names for what `latex` may use the value of: its variables, `ans`
 * included, and its functions, as a(b+c) may be a times b+c. Not what it solves
 * for, whatever its value on the sheet. None if it can't be read (yet).
 */
export const unknownsOf = remembered((latex: string): readonly string[] => {
  try {
    // Read raw, as whether det(AB) is valid depends on what A and B are.
    if (isStillTyping(latex) || !parse(latex, { form: 'raw' }).isValid) return [];
    const expr = parse(latex);
    const engineLetters = ENGINE_LETTERS.filter((letter) => expr.symbols.includes(letter));
    const solved = solvedFor(expr);
    return [...new Set([...expr.unknowns, ...engineLetters, ...functionsIn(expr)])].filter((name) => !solved.includes(name));
  } catch {
    return [];
  }
});

// The CE reads a letter before a parenthesis as a function, a(b+c) as a of b+c,
// until it knows the letter has a value (parseWith).
function functionsIn(expr: Expression): string[] {
  return isFunction(expr) ? [expr.operator, ...expr.ops.flatMap(functionsIn)] : [];
}

/** The variables of the solves in `expr`: the x of solve(x²=4, x). */
function solvedFor(expr: Expression): string[] {
  const variables = expr.getSubexpressions('solve').flatMap((solve) => (isFunction(solve) ? solve.ops.slice(1) : []));
  return variables.filter((variable) => isSymbol(variable)).map(({ symbol }) => symbol);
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

// `latex` with the variables' values in it. The CE is told what each stands for
// before it reads the row: it would take A and B for numbers, and put BA in
// order as AB, or read A^{-1} as 1/A, both wrong for matrices.
function parseWith(latex: string, variables: Variables): Expression {
  const ce = getCE();
  const values = Object.fromEntries(Object.entries(variables).map(([name, value]) => [name, ce.box(value)]));
  ce.pushScope();
  try {
    for (const [name, value] of Object.entries(values)) ce.declare(name, { type: value.type });
    const expr = parse(latex);
    // With other letters left, the result is a formula, and shows its values as
    // their own rows do: 1.609x for ax, not ln(5)x.
    const isFormula = expr.unknowns.some((name) => !(name in values));
    if (isFormula) for (const name in values) values[name] = asShown(values[name]);
    return expr.subs(values);
  } finally {
    ce.popScope();
  }
}

// Unreadable `latex` that a number at the end would make readable is only
// unfinished: `2+`, `x=`. Empty slots are isStillTyping's to catch.
function readableOnceFinished(latex: string, variables: Variables): boolean {
  return parseWith(`${latex}1`, variables).isValid;
}

/** What evaluating an expression can give: see evaluateLatex. */
export type Answer = Evaluation | { failed: FailureReason } | 'Undefined' | 'Unfinished' | 'Pending' | null;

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
 * typing could make readable (`2+*3`, `2)`) or a function that failed.
 * 'Pending' is a solve still waiting for Giac: evaluate again once it answers
 * (subscribeToGiac). `{ failed }` is why a solve found no roots, or a matrix
 * can't be worked out, or that its numbers are too large (10^(10^100)), or
 * what to write differently: a function that needs parentheses (ln 2 ln 7), a
 * derivative's order (d²/d²x).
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
    return ce.withTimeLimit(limits.decimal, () => compiledSum(ce, expr) ?? expr.N());
  }
}

// What rounding leaves of a part that is really 0, as a share of the number:
// (−1)^0.2 to the fifth is −1 and 10^−16 of i.
const ROUNDING = 1e-14;
// How little a result changes, as a share of it, once it has digits enough.
const SETTLED = 1e-15;

/** A number as a row can show it: its LaTeX in decimals and in its exact form, if it has one. */
type NumberForms = { decimal: string; exact: string | null; value: Value; isReal: boolean };

/**
 * `expr` in decimals, worked out to many more digits than are shown, as steps
 * on the way may lose some: cos(e^100) loses 43. It is 0 where rounding is all
 * it comes to: ln 6−ln 2−ln 3 is −7×10^−21 at the CE's own 21 digits, and
 * shrinks with every digit more, unlike a number that is only small. What
 * never settles is divided by such a 0, or needs more digits still, as
 * sin(e^3000) does: it has no value.
 */
function preciseDecimal(expr: Expression): Expression {
  const ce = getCE();
  const workOut = (digits: number) => {
    const value = ce.function('N', [expr, digits]).evaluate();
    const parts = partsOf(value);
    const size = sizeOf(parts);
    // Too few digits may leave 0 of a tiny number (1−tanh 100), and ∞ of what is divided by it.
    return { value, parts, size, isTelling: isFiniteNumber(parts) && !size.isZero() };
  };
  const readings = [workOut(50)];
  for (const digits of [100, 500, 1000]) {
    const next = workOut(digits);
    // No number at all: a formula.
    if (next.parts.re.isNaN()) return next.value;
    const told = readings.findLast((reading) => reading.isTelling);
    if (told && next.isTelling) {
      if (next.size.lt(told.size.mul(1e-5))) return ce.Zero;
      if (distance(next.parts, told.parts).lt(next.size.mul(SETTLED))) return next.value;
    }
    readings.push(next);
  }
  // Still 0, or ∞, near the end: one that tells after it may be rounding.
  return readings.slice(-2).find((reading) => !reading.isTelling)?.value ?? ce.NaN;
}

/** The forms of a number, real or complex, from its exact value and its decimal one; null for anything else, or ∞. */
function numberForms(exact: Expression, decimal: Expression): NumberForms | null {
  const parts = partsOf(decimal);
  if (!isFiniteNumber(parts)) return null;
  const ce = getCE();
  const { re, im } = withoutNoise(parts, sizeOf(parts).mul(ROUNDING));
  // Its value where it has no exact form to show: exact, unless that would
  // bring back rounding the decimal is free of, in a part that is really 0 or
  // a number that is that decimal (tan 20° tan 70° is 1).
  const unshown = (): Value => {
    if (isKeptWhole(exact)) return exact.json;
    const rounded = toMathJson({ re, im });
    if (!re.eq(parts.re) || !im.eq(parts.im) || !canKeepExact(exact)) return rounded;
    return preciseDecimal(ce.function('Subtract', [exact, ce.box(rounded)])).is(0) ? rounded : exact.json;
  };
  if (im.isZero()) {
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

/** `value`, or each entry of a matrix, exact only where it is whole or has an exact form to show, else rounded. */
function asShown(value: Expression): Expression {
  if (isFunction(value) && value.operator === 'List') return getCE().function('List', value.ops.map(asShown));
  if (isKeptWhole(value)) return value;
  const decimal = value.N();
  const isShownExact = numberForms(value, decimal)?.exact !== null;
  return isShownExact ? value : getCE().box(toMathJson(partsOf(decimal)));
}

/** a+bi, from the LaTeX of a and b: 2i for 0 and 2, 3−i for 3 and −1. */
function complexLatex(a: string, b: string): string {
  const imaginary = `${b.replace(/^(-?)1$/, '$1')}\\imaginaryI`;
  const sign = b.startsWith('-') ? '' : '+';
  return toKatexLatex(a === '0' ? imaginary : `${a}${sign}${imaginary}`);
}

/** The forms of an entry of a list or a matrix; null if it isn't a number. */
function entryForms(entry: Expression): NumberForms | null {
  const decimal = isQuick(entry) ? preciseDecimal(entry) : entry.N();
  return numberForms(decimal.is(0) ? getCE().Zero : entry, decimal);
}

/**
 * The answer for a list, such as solve's roots, [2, −2], or for a matrix, a list
 * of its rows; null for a list that isn't all numbers. Each entry is approximated
 * on its own, as a solve's variable counts as an unknown of the row.
 */
function listAnswer(list: Expression & FunctionInterface, numbers: NumberSystem): Answer {
  const matrix = matrixRows(list);
  const rows = matrix ?? [list.ops];
  const layOut = matrix ? matrixLatex : ([items]: string[][]) => `\\left[${items.join(',\\ ')}\\right]`;

  const forms = rows.map((row) => row.map(entryForms));
  if (forms.every((row) => row.every((entry) => entry !== null))) {
    if (numbers === 'REAL' && !forms.flat().every((entry) => entry.isReal)) return 'Undefined';
    return {
      display: layOut(forms.map((row) => row.map((entry) => entry.decimal))),
      exact: forms.flat().some((entry) => entry.exact)
        ? layOut(forms.map((row) => row.map((entry) => entry.exact ?? entry.decimal)))
        : null,
      // No other row can use a list.
      value: matrix && ['List', ...forms.map((row): Value => ['List', ...row.map((entry) => entry.value)])],
    };
  }

  if (!matrix) return null;
  // An entry in letters (2x) shows as it is; one with no value (1/0) leaves none to the matrix.
  if (!list.unknowns.length) return 'Undefined';
  return { display: layOut(matrix.map((row) => row.map((entry) => toKatexLatex(shortenNumbers(entry.latex))))), exact: null, value: null };
}

function compute(latex: string, { angle, numbers }: AnswerModes, variables: Variables, limits: Limits | null): Answer {
  if (isStillTyping(latex)) return 'Unfinished';
  // `variables` has d where the CE reads it as a letter and a row gives it a value.
  if (!('d' in variables) && hasMisformedDerivative(latex)) return { failed: 'derivative-order' };
  const ce = getCE();

  ce.angularUnit = angle === 'DEG' ? 'deg' : 'rad';
  numberSystem = numbers;

  const expr = parseWith(latex, variables);
  const misused = missingParentheses(expr) ?? matrixMisuse(expr);
  if (misused) return { failed: misused };
  if (!expr.isValid) return readableOnceFinished(latex, variables) ? 'Unfinished' : null;
  const tooLarge = limits ? ce.withTimeLimit(limits.exact, () => isTooLarge(expr)) : isTooLarge(expr);
  if (tooLarge) return { failed: 'too-large' };

  // The CE evaluates exactly (1/2 + 1/3 is 5/6); a closed result is also
  // approximated. A symbolic one stays exact: N() would show √(2x) as 1.414√x.
  const evaluated = evaluateExactly(ce, expr, limits);
  // What a typed decimal is in comes out rounded: only `expr` still has it all.
  const unrounded = hasDecimal(evaluated.json) ? expr : evaluated;
  const precise = isQuick(unrounded) ? preciseDecimal(unrounded) : null;
  const exact = precise?.is(0) ? ce.Zero : evaluated;
  // A solve, wherever it sits in the expression, waiting for Giac or failed.
  const solve = solveStatus(exact);
  if (solve === 'pending') return 'Pending';
  if (solve) return { failed: solve };
  const failed = matrixFailure(exact);
  if (failed) return { failed };
  // Any other function that failed.
  if (!exact.isValid) return null;

  if (isFunction(exact) && exact.operator === 'List') {
    const answer = listAnswer(exact, numbers);
    if (answer) return answer;
  }

  const result = expr.unknowns.length ? exact : precise ?? exact.N();
  // A function may only fail once its arguments are decimals: floor(ln −5).
  if (!result.isValid) return null;
  const number = numberForms(exact, result);
  if (number) {
    if (numbers === 'REAL' && !number.isReal) return 'Undefined';
    // The row already written as its exact form (1/2, π^2) shows its decimal.
    // It is compared as typed, and as the CE writes it, which for e^-2 is 1/e^2.
    const written = [latex, toKatexLatex(ungrouped(parse(latex, { form: 'raw' }).latex))];
    const restated = number.exact !== null && written.includes(number.exact);
    return { display: number.decimal, exact: restated ? null : number.exact, value: number.value };
  }

  // A statement (2=3, e=2, y>2) has no value to show, as in Desmos: the CE says
  // whether it is true, in logic symbols (⊤, ⊥).
  if (result.type.matches('boolean')) return { display: '', exact: null, value: null };

  // ∞, or not a number at all.
  if (typeof result.valueOf() === 'number') return 'Undefined';

  // For non-numeric results (symbolic), return the LaTeX representation
  const latex_out = toKatexLatex(shortenNumbers(result.latex));
  if (latex_out && latex_out !== 'Undefined' && latex_out !== 'NaN' && !latex_out.includes('infty')) {
    return { display: latex_out, exact: null, value: null };
  }

  return 'Undefined';
}
