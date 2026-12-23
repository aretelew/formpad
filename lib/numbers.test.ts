import { describe, expect, it } from 'vitest';
import { BigDecimal, ComputeEngine } from '@cortex-js/compute-engine';
import { formatNumber, isTooLarge, partsOf, roundTo, shortenNumbers, toMathJson } from './numbers';

const ce = new ComputeEngine();

describe('formatNumber', () => {
  it.each([
    [0, '0'],
    [-0.5, '-0.5'],
    [1 / 3, '0.3333333333'],
    [123456789.25, '123456789.3'],
    [999999999.99, '1\\times10^{9}'],
    [0.001, '0.001'],
    [0.000999, '9.99\\times10^{-4}'],
    // A 5 after the last digit shown rounds away from zero.
    [5586853485, '5.58685349\\times10^{9}'],
    [-5586853485, '-5.58685349\\times10^{9}'],
    ['1.2345678949e+434', '1.23456789\\times10^{434}'],
    ['-9.9999999999e-501', '-1\\times10^{-500}'],
  ])('shows %s as %s', (value, expected) => {
    expect(formatNumber(new BigDecimal(value))).toBe(expected);
  });
});

describe('partsOf and toMathJson', () => {
  it.each(['5', '0.1', '9^{999}', 'e^{-1000}', '\\left(1+i\\right)^{5000}', '-e^{1000}+i'])('keep the value of %s', (latex) => {
    const value = ce.parse(latex).N();
    const kept = partsOf(ce.box(toMathJson(partsOf(value))));
    expect(formatNumber(kept.re)).toBe(formatNumber(partsOf(value).re));
    expect(formatNumber(kept.im)).toBe(formatNumber(partsOf(value).im));
  });
});

describe('shortenNumbers', () => {
  it.each([
    ['194\\,207\\,916\\,858\\,072\\,401\\,073\\,330x', '1.94207917\\times10^{23}x'],
    ['\\frac{x}{3.248\\,098\\,150\\,471\\cdot10^{434}}', '\\frac{x}{3.24809815\\times10^{434}}'],
    // As a power's base, it needs parentheses, with the CE's braces or without.
    ['{3.248\\,098\\cdot10^{434}}^{x}', '\\left(3.248098\\times10^{434}\\right)^{x}'],
    ['194\\,207\\,916\\,858\\,072\\,401\\,073\\,330^{x}', '\\left(1.94207917\\times10^{23}\\right)^{x}'],
    // What a formula shows in full, or isn't one number, stays.
    ['1\\,234\\,567x+1.609\\,437\\,912\\,434\\,100\\,374\\,6y', '1\\,234\\,567x+1.609\\,437\\,912\\,434\\,100\\,374\\,6y'],
    ['2^{x}+3\\cdot10^{x}', '2^{x}+3\\cdot10^{x}'],
  ])('writes %s as %s', (latex, expected) => {
    expect(shortenNumbers(latex)).toBe(expected);
  });
});

describe('toMathJson', () => {
  it.each([
    ['9007199254740991', 9007199254740991],
    ['12157665459056928801', { num: '12157665459056928801' }],
    ['-100000000000000001', { num: '-100000000000000001' }],
    ['0.1', 0.1],
  ])('writes %s with all its digits', (value, expected) => {
    expect(toMathJson({ re: new BigDecimal(value), im: BigDecimal.ZERO })).toEqual(expected);
  });
});

describe('roundTo', () => {
  it.each([
    ['1.005', 2, '1.01'],
    ['1250', -2, '1300'],
    ['-2.5', 0, '-3'],
    // 4.5, but for the digits it was worked out to.
    ['4.49999999999999999999', 0, '5'],
    ['1.23', 400, '1.23'],
    ['1.5e+400', 0, '1.5e+400'],
  ])('rounds %s to %s places: %s', (value, places, expected) => {
    expect(String(roundTo(new BigDecimal(value), places))).toBe(expected);
  });
});

describe('isTooLarge', () => {
  it.each(['10^{10^{100}}', '9^{9^{9^{9}}}', '1+\\frac{1}{9^{9^{9^{9}}}}', '\\left(10^{17}\\right)!', '\\cosh\\left(-10^{20}\\right)', '\\ln\\left(e^{10^{17}}\\right)'])(
    'is so of %s',
    (latex) => expect(isTooLarge(ce.parse(latex))).toBe(true),
  );

  it.each(['9^{9^{9}}', '10^{9\\cdot10^{15}}', '1000000!', '1^{10^{100}}', 'i^{10^{20}}', '0^{-1}', '7^{\\frac{1}{0}}', '10^{-10^{100}}', 'x^{10^{100}}'])(
    'is not of %s',
    (latex) => expect(isTooLarge(ce.parse(latex))).toBe(false),
  );
});

describe('shortenNumbers', () => {
  const LONG = '194\\,207\\,916\\,858\\,072\\,401\\,073\\,330';
  const SHORT = '1.94207917\\times10^{23}';
  it.each([
    [`\\frac{${LONG}^{x}}{y}`, `\\frac{\\left(${SHORT}\\right)^{x}}{y}`],
    [`\\sqrt{${LONG}^{x}}`, `\\sqrt{\\left(${SHORT}\\right)^{x}}`],
    [`{${LONG}}^{x}`, `\\left(${SHORT}\\right)^{x}`],
    [`{x${LONG}}^{y}`, `{x${SHORT}}^{y}`],
    [`x^{${LONG}}`, `x^{${SHORT}}`],
  ])('keeps the braces of %s in pairs', (latex, short) => {
    expect(shortenNumbers(latex)).toBe(short);
  });
});
