// Which exact results are worth showing in place of a decimal, and which are
// worth keeping for the rows that use them.

import type { Expression, MathJsonExpression } from '@cortex-js/compute-engine';

// An exact form is shown when it is built from integers, fractions, roots,
// rational powers, π and e (5/6, 2√2, (1+√5)/2, π/4), as a TI calculator
// shows them. Anything else (ln 2, sin 1, 2^π, a decimal typed in) is shown as
// a decimal: writing it back unevaluated says nothing the row didn't.
const OPERATORS = new Set(['Add', 'Subtract', 'Negate', 'Multiply', 'Divide', 'Rational', 'Sqrt', 'Root', 'Power']);
const CONSTANTS = new Set(['Pi', 'ExponentialE']);

// Past this many numbers and constants, or an integer this long, the decimal
// is easier to read: 2^-100 is better as 7.888609052×10^-31, and 8451/17017
// as 0.496621026. Four digits (up to 9999) is where a TI-84 stops showing
// fractions too.
const MAX_LEAVES = 8;
const MAX_DIGITS = 4;

/**
 * The LaTeX of `value`'s exact form, if it has one worth showing; else null.
 * An integer has none: its decimal is already exact.
 */
export function exactForm(value: Expression): string | null {
  const json = value.json;
  if (isNumber(json)) return null;
  const leaves = countLeaves(json);
  if (leaves === null || leaves > MAX_LEAVES) return null;
  return ungrouped(value.latex);
}

/** The CE groups digits (1\,000); the calculator's numbers never are. */
export const ungrouped = (latex: string) => latex.replace(/(\d)\\,(?=\d)/g, '$1');

// Other functions that take little to work out, unlike an integral or a sum.
const FUNCTIONS = new Set([
  'Abs', 'Ln', 'Log', 'Complex',
  'Sin', 'Cos', 'Tan', 'Sec', 'Csc', 'Cot', 'Arcsin', 'Arccos', 'Arctan', 'Arcsec', 'Arccsc', 'Arccot',
  'Sinh', 'Cosh', 'Tanh', 'Sech', 'Csch', 'Coth', 'Arsinh', 'Arcosh', 'Artanh', 'Arsech', 'Arcsch', 'Arcoth',
]);

// How long the MathJSON may be of a value worked out again: with more digits,
// for a formula as long as anyone types; and by the rows that use it, so that
// one built on the row above's, row after row, doesn't grow for ever.
const MAX_LENGTH = 1000;
const MAX_KEPT_LENGTH = 200;

/** Whether `value` is quick to work out again. */
export function isQuick(value: Expression): boolean {
  const json = value.json;
  return Array.isArray(json) && isClosedForm(json) && JSON.stringify(json).length <= MAX_LENGTH;
}

/**
 * Whether `value` is a whole number a variable can stand for with all its
 * digits: longer ones would double in length with each row that squares the last.
 */
export function isKeptWhole(value: Expression): boolean {
  const json = value.json;
  return isNumber(json) && value.isInteger === true && JSON.stringify(json).length <= MAX_LENGTH;
}

/**
 * Whether a variable can stand for `value` itself, though it has no exact form
 * worth showing: 8^(1/2^50) is 1 to the digits a decimal has, but its 2^50th
 * power is 8. A fraction can't: one too long to show gets longer with each
 * term of a sum it is in, for seconds.
 */
export function canKeepExact(value: Expression): boolean {
  const json = value.json;
  return isQuick(value) && value.operator !== 'Rational' && !hasDecimal(json) && JSON.stringify(json).length <= MAX_KEPT_LENGTH;
}

function isClosedForm(json: MathJsonExpression): boolean {
  if (typeof json === 'string') return CONSTANTS.has(json);
  if (!Array.isArray(json)) return isNumber(json);
  const [op, ...args] = json as [string, ...MathJsonExpression[]];
  return (OPERATORS.has(op) || FUNCTIONS.has(op)) && args.every(isClosedForm);
}

/** Whether `json` holds a decimal (0.5, 1e-7): what is typed with one is shown in decimals. */
export function hasDecimal(json: MathJsonExpression): boolean {
  if (typeof json === 'number') return !Number.isInteger(json);
  if (Array.isArray(json)) return (json.slice(1) as MathJsonExpression[]).some(hasDecimal);
  return typeof json === 'object' && 'num' in json && !isInteger(json.num);
}

function isNumber(json: MathJsonExpression): boolean {
  return typeof json === 'number' || (typeof json === 'object' && !Array.isArray(json) && 'num' in json);
}

function isInteger(text: string): boolean {
  return /^-?\d+$/.test(text);
}

// The numbers and constants in `json`; null if it holds anything else.
function countLeaves(json: MathJsonExpression): number | null {
  if (typeof json === 'number') {
    return Number.isInteger(json) && String(Math.abs(json)).length <= MAX_DIGITS ? 1 : null;
  }
  if (typeof json === 'string') return CONSTANTS.has(json) ? 1 : null;
  if (!Array.isArray(json)) {
    return 'num' in json && isInteger(json.num) && json.num.replace('-', '').length <= MAX_DIGITS ? 1 : null;
  }
  const [op, ...args] = json;
  if (typeof op !== 'string' || !OPERATORS.has(op)) return null;
  // A power is exact to a rational power only: 2^π is a decimal.
  if (op === 'Power' && !isRational(args[1])) return null;
  let leaves = 0;
  for (const arg of args) {
    const count = countLeaves(arg);
    if (count === null) return null;
    leaves += count;
  }
  return leaves;
}

function isRational(json: MathJsonExpression | undefined): boolean {
  if (typeof json === 'number') return Number.isInteger(json);
  if (!Array.isArray(json)) return false;
  const [op, ...args] = json;
  if (op === 'Negate') return isRational(args[0]);
  return (op === 'Rational' || op === 'Divide') && args.every((arg) => typeof arg === 'number' && Number.isInteger(arg));
}
