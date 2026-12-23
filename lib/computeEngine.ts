import {
  CancellationError,
  ComputeEngine,
  isFunction,
  isSymbol,
  type Expression,
  type MathJsonExpression,
} from '@cortex-js/compute-engine';
import { extendEngine, solveStatus } from './engineFunctions';
import { exactForm } from './exactForm';
import { inRows, matrixColumns, matrixEntries, matrixFailure, matrixLatex, matrixMisuse } from './matrices';
import type { AnswerModes, NumberSystem } from './modes';
import type { FailureReason } from './rows';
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

/** A value `ans` or a variable stands for: exact (1/3, as MathJSON) where it has a simple exact form. */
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

/** The CE's names for the variables `latex` uses, `ans` included; none if it can't be read (yet). */
export const unknownsOf = remembered((latex: string): readonly string[] => {
  try {
    // Read raw, as whether det(AB) is valid depends on what A and B are.
    if (isStillTyping(latex) || !parse(latex, { form: 'raw' }).isValid) return [];
    const expr = parse(latex);
    const engineLetters = ENGINE_LETTERS.filter((letter) => expr.symbols.includes(letter));
    return [...new Set([...expr.unknowns, ...engineLetters, ...calledLetters(expr)])];
  } catch {
    return [];
  }
});

// The CE reads a letter before a parenthesis as a function, a(b+c) as a of b+c,
// until it knows the letter has a value (parseWith).
function calledLetters(expr: Expression): string[] {
  if (!isFunction(expr)) return [];
  const letter = /^[a-zA-Z](?:_|$)/.test(expr.operator) ? [expr.operator] : [];
  return [...letter, ...expr.ops.flatMap(calledLetters)];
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
    return parse(latex).subs(values);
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
 * typing could make readable (`2+*3`, `2)`) or a
 * function that failed. 'Pending' is a solve still waiting for Giac: evaluate
 * again once it answers (subscribeToGiac). `{ failed }` is why a solve found no
 * roots, or a matrix can't be worked out.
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

/** The forms of a number, real or complex, from its exact value and its decimal one; null for anything else, or ∞. */
function numberForms(exact: Expression, decimal: Expression): NumberForms | null {
  if (!isFinite(decimal.re) || !isFinite(decimal.im)) return null;
  const least = Math.hypot(decimal.re, decimal.im) * ROUNDING;
  const [re, im] = [decimal.re, decimal.im].map((part) => (Math.abs(part) < least ? 0 : part));
  if (im === 0) {
    const form = exactForm(exact);
    return { decimal: formatNumber(re), exact: form && toKatexLatex(form), value: form ? exact.json : re, isReal: true };
  }

  // The imaginary part is the real part of z/i: asked for its Imaginary, the
  // CE leaves √−8 as it is, but divides it by i to 2√2.
  const ce = getCE();
  const realPart = (z: Expression) => ce.function('Real', [z]).evaluate();
  const exactIm = realPart(ce.function('Divide', [exact, ce.I]).evaluate());
  const reForm = exactForm(realPart(exact));
  let imForm = exactForm(exactIm);
  if (imForm && exactIm.operator === 'Add') imForm = `\\left(${imForm}\\right)`;
  const isExact = reForm !== null || imForm !== null;
  return {
    decimal: complexLatex(formatNumber(re), formatNumber(im)),
    exact: isExact ? complexLatex(reForm ?? formatNumber(re), imForm ?? formatNumber(im)) : null,
    value: isExact ? exact.json : ['Complex', re, im],
    isReal: false,
  };
}

/** a+bi, from the LaTeX of a and b: 2i for 0 and 2, 3−i for 3 and −1. */
function complexLatex(a: string, b: string): string {
  const imaginary = `${b.replace(/^(-?)1$/, '$1')}\\imaginaryI`;
  const sign = b.startsWith('-') ? '' : '+';
  return toKatexLatex(a === '0' ? imaginary : `${a}${sign}${imaginary}`);
}

/**
 * The answer for several numbers, laid out by `layOut`; null if they aren't all
 * numbers. Each is approximated on its own, as a solve's variable counts as an
 * unknown of the row.
 */
function entriesAnswer(
  entries: readonly Expression[],
  numbers: NumberSystem,
  layOut: (forms: string[]) => string,
  valueOf: (values: Value[]) => Value | null,
): Answer {
  const items = entries.map((entry) => numberForms(entry, entry.N())).filter((item) => item !== null);
  if (items.length < entries.length) return null;
  if (numbers === 'REAL' && !items.every((item) => item.isReal)) return 'Undefined';
  return {
    display: layOut(items.map((item) => item.decimal)),
    exact: items.some((item) => item.exact) ? layOut(items.map((item) => item.exact ?? item.decimal)) : null,
    value: valueOf(items.map((item) => item.value)),
  };
}

/** A list, such as solve's roots: [2, −2]. No other row can use it. */
function listAnswer(items: readonly Expression[], numbers: NumberSystem): Answer {
  return entriesAnswer(items, numbers, (forms) => `\\left[${forms.join(',\\ ')}\\right]`, () => null);
}

function matrixAnswer(matrix: Expression, columns: number, numbers: NumberSystem): Answer {
  const entries = matrixEntries(matrix);
  const layOut = (forms: string[]) => matrixLatex(inRows(forms, columns));
  const answer = entriesAnswer(entries, numbers, layOut, (values) => [
    'List',
    ...inRows(values, columns).map((row): Value => ['List', ...row]),
  ]);
  if (answer) return answer;
  // An entry in letters (2x) shows as it is; one with no value (1/0) leaves none to the matrix.
  if (!matrix.unknowns.length) return 'Undefined';
  return { display: layOut(entries.map((entry) => toKatexLatex(entry.latex))), exact: null, value: null };
}

function compute(latex: string, { angle, numbers }: AnswerModes, variables: Variables, limits: Limits | null): Answer {
  if (isStillTyping(latex)) return 'Unfinished';
  const ce = getCE();

  ce.angularUnit = angle === 'DEG' ? 'deg' : 'rad';
  numberSystem = numbers;

  const expr = parseWith(latex, variables);
  const misused = matrixMisuse(expr);
  if (misused) return { failed: misused };
  if (!expr.isValid) return readableOnceFinished(latex, variables) ? 'Unfinished' : null;

  // The CE evaluates exactly (1/2 + 1/3 is 5/6); a closed result is also
  // approximated. A symbolic one stays exact: N() would show √(2x) as 1.414√x.
  const exact = evaluateExactly(ce, expr, limits);
  // A solve, wherever it sits in the expression, waiting for Giac or failed.
  const solve = solveStatus(exact.errors);
  if (solve === 'pending') return 'Pending';
  if (solve) return { failed: solve };
  const failed = matrixFailure(exact);
  if (failed) return { failed };
  // Any other function that failed.
  if (!exact.isValid) return null;

  if (isFunction(exact) && exact.operator === 'List') {
    const columns = matrixColumns(exact);
    const answer = columns ? matrixAnswer(exact, columns, numbers) : listAnswer(exact.ops, numbers);
    if (answer) return answer;
  }

  const result = expr.unknowns.length ? exact : exact.N();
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
