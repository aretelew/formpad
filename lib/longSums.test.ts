import { ComputeEngine } from '@cortex-js/compute-engine';
import { describe, expect, it } from 'vitest';
import { evaluateLatex, type Limits } from './computeEngine';
import { compiledSum } from './longSums';

const sum = (term: string, to = 2000, from = 1) => `\\sum_{n=${from}}^{${to}}${term}`;
const product = (term: string, to: number) => `\\prod_{n=1}^{${to}}${term}`;

describe('compiledSum', () => {
  const compiled = (latex: string, unit: 'rad' | 'deg' = 'rad') => {
    const ce = new ComputeEngine();
    ce.angularUnit = unit;
    const value = compiledSum(ce, ce.parse(latex))?.valueOf();
    return typeof value === 'number' ? Number(value.toPrecision(10)) : null;
  };

  it.each([
    [sum('\\frac{1}{n^{2}}', 100_000), 1.644924067],
    [sum('\\frac{1}{n}', 1_000_000), 14.39272672],
    [sum('\\sqrt{n}', 100_000), 21082008.97],
    [sum('n', 5000), 12502500],
    [sum('\\sum_{k=1}^{500}\\frac{1}{n+k}', 500), 686.5472546],
    [product('\\left(1+\\frac{1}{n^{2}}\\right)', 5000), 3.675342842],
    [`\\sqrt{6${sum('\\frac{1}{n^{2}}', 5000)}}`, 3.141401681],
    [sum('\\frac{1}{0.1n-0.35}'), 64.96244703],
  ])('works out %s', (latex, value) => {
    expect(compiled(latex)).toBe(value);
  });

  it('is in the angle unit', () => {
    const latex = sum('\\frac{\\sin\\left(n\\right)^{2}}{n}');
    const added = (unit: number) => Array.from({ length: 2000 }, (_, i) => Math.sin((i + 1) * unit) ** 2 / (i + 1)).reduce((a, b) => a + b);
    expect(compiled(latex)).toBe(Number(added(1).toPrecision(10)));
    expect(compiled(latex, 'deg')).toBe(Number(added(Math.PI / 180).toPrecision(10)));
  });

  // JavaScript has a value for each of these, with wrong digits among the ten shown.
  it.each([
    ['terms that cancel', sum('n^{3}', 1000, -1000)],
    ['sums that cancel', `${sum('\\frac{1}{n}')}-${sum('\\frac{1}{n}')}`],
    ['a function of sums that cancel', `\\frac{1}{${sum('\\frac{1}{n^{3}}')}-${sum('\\frac{1}{n^{3}}', 2001)}}`],
    ['a sine of a whole number too long for JavaScript', sum('\\sin\\left(n^{6}\\right)')],
    ['a sine of a sum that long', `\\sin\\left(${sum('n^{5}')}\\right)`],
    ['a sine of a number typed that long', sum('\\sin\\left(12345678901234567n\\right)')],
    ['a sine of a large decimal', sum('\\sin\\left(\\sqrt{2}n\\cdot n\\cdot n\\right)', 5000)],
    ['a division by almost 0, which is 0', sum('\\frac{1}{0.1n-0.3}')],
    ['a division by 0 in a term too small to show it', sum('\\frac{e^{-n}}{0.1n-0.3}')],
    ['a decimal halfway between two', `\\left(${sum('\\left(0.35-n\\right)', 150)}\\right)^{2}`],
    ['roundings that add up', `\\sin\\left(${sum('\\sin\\left(\\sqrt{2}\\right)', 900)}\\right)`],
    ['terms that overflow on the way', sum('\\frac{1}{\\ln\\left(2^{n}+1\\right)}')],
    ['terms that overflow, to a power written in digits', sum('\\frac{1}{\\sqrt[200]{n^{200}+1}}')],
    ['a factorial', sum('\\frac{1}{\\ln\\left(n!\\right)}', 2000, 2)],
    ['a product that gets too small on the way', product('\\frac{n}{730}', 2000)],
    ['a product that gets to 0 on the way', product('\\frac{n}{1104}', 3000)],
  ])('leaves %s to the engine', (_, latex) => {
    expect(compiled(latex)).toBeNull();
  });

  it.each(['\\tan\\left(n\\right)', '\\frac{1}{\\sin\\left(n\\right)}', '\\frac{1}{\\cos\\left(n\\right)}', '\\sqrt{\\left|\\tan\\left(n\\right)\\right|}', '\\frac{e^{-n}}{\\cos\\left(n\\right)}'])(
    'leaves a sum with a term that has no value to the engine: %s in degrees', (term) => {
      expect(compiled(sum(term), 'deg')).toBeNull();
    });
});

describe('a long sum', () => {
  // The quick worker's limits (lib/evaluation/quick.ts), with room for a busy machine.
  const evaluate = (latex: string, limits: Limits = { exact: 400, decimal: 400 }) => evaluateLatex(latex, { angle: 'RAD', numbers: 'REAL' }, {}, limits);

  it('comes to its decimal, where its exact fraction takes too long', () => {
    expect(evaluate(sum('\\frac{1}{n^{2}}', 100_000))).toMatchObject({ display: '1.644924067', exact: null });
  });

  it.each([
    [sum('\\frac{1}{n\\left(n+1\\right)}', 1500), '\\frac{1500}{1501}'],
    [sum('\\pi'), '2000\\pi'],
    [sum('e', 1500), '1500e'],
    [sum('\\sqrt{2}', 1500), '1500\\sqrt{2}'],
  ])('keeps an exact form the engine is quick to find: %s', (latex, exact) => {
    expect(evaluate(latex)).toMatchObject({ exact });
  });

  it('stops at the time limit, however long it is', () => {
    const started = performance.now();
    expect(evaluate(sum('\\frac{\\sin\\left(n\\right)^{2}}{n}', 900_000_000), { exact: 50, decimal: 50 })).toBe('TimedOut');
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
