// Numbers of any size. The Compute Engine works with numbers up to
// 10^(9×10^15), but its `re` and `im` are JavaScript's, which stop at 10^308,
// and are 0 below 10^−324: read a result with partsOf instead.

import { BigDecimal, isFunction, type Expression, type MathJsonExpression } from '@cortex-js/compute-engine';
import { ungrouped } from './exactForm';

/** A complex number, or a real one, whose `im` is 0. */
export type Complex = { re: BigDecimal; im: BigDecimal };

/** The value of `expr`; NaN in both parts if it isn't a number. */
export const partsOf = (expr: Expression): Complex => ({
  re: new BigDecimal(expr.bignumRe ?? expr.re),
  im: new BigDecimal(expr.bignumIm ?? expr.im),
});

export const isFiniteNumber = ({ re, im }: Complex) => re.isFinite() && im.isFinite();

/** How large a number is: the size of its larger part. */
export const sizeOf = ({ re, im }: Complex): BigDecimal => (re.abs().gt(im.abs()) ? re.abs() : im.abs());

/** How far apart two numbers are, as sizeOf measures it. */
export const distance = (a: Complex, b: Complex): BigDecimal => sizeOf({ re: a.re.sub(b.re), im: a.im.sub(b.im) });

/** `value` with a part smaller than `least`, which only rounding left, as 0. */
export function withoutNoise({ re, im }: Complex, least: BigDecimal): Complex {
  const [cleanRe, cleanIm] = [re, im].map((part) => (part.abs().lt(least) ? BigDecimal.ZERO : part));
  return { re: cleanRe, im: cleanIm };
}

/** `value` as MathJSON, each part a JavaScript number where it fits one, else (past 2^53, or below 10^−324) its first 21 digits, the CE's own precision. */
export function toMathJson({ re, im }: Complex): MathJsonExpression {
  const [jsonRe, jsonIm] = [re, im].map((part) => {
    const number = part.toNumber();
    const fits = Math.abs(number) <= Number.MAX_SAFE_INTEGER && (number !== 0 || part.isZero());
    return fits ? number : { num: part.toPrecision(21).toString() };
  });
  return im.isZero() ? jsonRe : ['Complex', jsonRe, jsonIm];
}

const powerOf10 = (exponent: number) => new BigDecimal(`1e${exponent}`);

/** The b of `value`, not 0, as a×10^b, with 1 ≤ |a| < 10. */
const exponentOf = (value: BigDecimal) => value.exponent + String(value.abs().significand).length - 1;

/** `value`, not 0, to `digits` significant digits, half away from zero: BigDecimal's own toPrecision rounds it to even. */
function toDigits(value: BigDecimal, digits: number): BigDecimal {
  const places = digits - 1 - exponentOf(value);
  return value.mul(powerOf10(places)).round().mul(powerOf10(-places));
}

// Numbers are shown as Desmos shows them: up to 10 significant digits, and
// "a×10^b" (mantissa up to 9 digits) at or above 10^9 or below 10^-3, where
// printing every digit would suggest precision the number may not have.
export function formatNumber(value: number | BigDecimal): string {
  // A whole number may come with all its digits, 280,000 for 64000!.
  const number = new BigDecimal(value).toPrecision(40);
  if (number.isZero()) return '0';
  // Round first, so 999999999.99 counts as the 1×10^9 it prints as.
  const rounded = toDigits(number, 10);
  const size = exponentOf(rounded);
  if (size < 9 && size >= -3) return String(rounded.toNumber());
  const short = toDigits(number, 9);
  const exponent = exponentOf(short);
  return `${short.mul(powerOf10(-exponent)).toNumber()}\\times10^{${exponent}}`;
}

// A number as the CE writes it: its digits in threes, and its power of ten.
const WRITTEN = /(\{?)(\d{1,3}(?:\\,\d{3})*(?:\.\d+(?:\\,\d+)*)?)(?:\\cdot10\^\{(-?[\d\\,]+)\})?(\}?\^)?/g;
const MAX_WHOLE_DIGITS = 21;

/**
 * A formula's LaTeX, from the CE, with its giant and tiny numbers as results
 * show them: 1.94×10^953 x, not all 954 digits. The rest stay as they are.
 */
export function shortenNumbers(latex: string): string {
  return latex.replace(WRITTEN, (written, open: string, digits: string, exponent?: string, power = '') => {
    if (exponent === undefined && ungrouped(digits).split('.')[0].length <= MAX_WHOLE_DIGITS) return written;
    const short = formatNumber(new BigDecimal(`${ungrouped(digits)}e${ungrouped(exponent ?? '0')}`));
    if (open && power === '}^') return `\\left(${short}\\right)^`;
    // A brace with no other is around more than the number: \frac{10^{30}^x}{y}.
    return power === '^' ? `${open}\\left(${short}\\right)^` : `${open}${short}${power}`;
  });
}

/**
 * `value` to `places` decimal places, half away from zero. Negative places
 * round to tens, hundreds…
 */
export function roundTo(value: BigDecimal, places: number): BigDecimal {
  const shifted = value.mul(powerOf10(places));
  if (!shifted.isFinite() || shifted.isInteger()) return value;
  // To the digits a JavaScript number has: 4.5 may come as 4.49999999999999999999.
  return shifted.toPrecision(17).round().mul(powerOf10(-places));
}

// The CE's exponents are JavaScript numbers, exact to here.
const MAX_EXPONENT = Number.MAX_SAFE_INTEGER;

/** log10 |value|; 0 for 0, whose powers are never large. */
function log10(value: Complex): number {
  const size = sizeOf(value);
  if (size.isZero()) return 0;
  const exponent = exponentOf(size);
  const [re, im] = [value.re, value.im].map((part) => part.mul(powerOf10(-exponent)).toNumber());
  return exponent + Math.log10(Math.hypot(re, im));
}

/**
 * The power of ten of what `expr` comes to, if it can be far larger than its
 * operands; else 0. It is infinite where an operand is itself past 10^308, and
 * NaN where one is no number (x), or none at all (1/0).
 */
function powerOfTen(expr: Expression): number {
  if (!isFunction(expr)) return 0;
  const realPart = (operand: Expression) => {
    const value = partsOf(operand.N());
    return isFiniteNumber(value) ? value.re.toNumber() : NaN;
  };
  const [first, second] = expr.ops;
  switch (expr.operator) {
    case 'Power': {
      const exponent = realPart(second);
      return Math.abs(exponent) < 1000 ? 0 : exponent * log10(partsOf(first.N()));
    }
    case 'Factorial': {
      // Stirling's formula, but for its smaller terms.
      const n = realPart(first);
      return n > 1 ? n * Math.log10(n / Math.E) : 0;
    }
    case 'Sinh':
    case 'Cosh':
      return Math.abs(realPart(first)) * Math.LOG10E;
    default:
      return 0;
  }
}

/**
 * Whether `expr` holds a number past the CE's largest, as 10^(10^100) is. It is
 * looked for from the inside out, before `expr` is evaluated: the CE makes such
 * a number ∞, as it does 1/0, and takes seconds over 9^9^9^9, or 1 over it.
 */
export function isTooLarge(expr: Expression): boolean {
  if (!isFunction(expr)) return false;
  if (expr.ops.some(isTooLarge)) return true;
  const power = powerOfTen(expr);
  return power > MAX_EXPONENT || power === -Infinity;
}
