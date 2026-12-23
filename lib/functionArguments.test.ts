import { describe, expect, it } from 'vitest';
import { evaluateLatex } from './computeEngine';
import { formatNumber } from './numbers';
import { evaluateRows } from './evaluateRows';
import { needsParentheses } from './rows';

const evaluate = (latex: string) => evaluateLatex(latex, { angle: 'RAD', numbers: 'REAL' });
const { log: ln, sin, cos, sqrt, PI } = Math;

describe('a function without parentheses', () => {
  it.each([
    ['\\ln2\\ln7', 'ln'],
    ['5\\ln2\\ln7+1', 'ln'],
    ['\\ln2\\cdot\\ln7', 'ln'],
    ['\\ln2\\cdot-\\ln7', 'ln'],
    ['\\ln2\\div\\ln7', 'ln'],
    ['\\sin2\\sin3', 'sin'],
    ['\\sin2\\times\\sin3', 'sin'],
    ['\\sin2\\ln3', 'sin'],
    ['\\sin^{2}2\\cos3', 'sin'],
    ['\\log_{2}5\\ln3', 'log'],
    ['\\ln2\\operatorname{sech}3', 'ln'],
    ['\\operatorname{sech}2\\ln3', 'sech'],
    ['\\ln2\\operatorname{round}\\left(3\\right)', 'ln'],
    ['\\ln\\ln5', 'ln'],
    ['\\sin\\cos2', 'sin'],
    ['\\ln2\\left(\\ln3\\right)', 'ln'],
    ['\\ln\\frac{2\\ln3}{4}', 'ln'],
    ['\\ln\\left(2\\right)\\sin4\\ln5', 'sin'],
    ['\\int_{1}^{2}\\ln x\\ln xdx', 'ln'],
  ])('needs them with another in its argument: %s', (latex, name) => {
    expect(evaluate(latex)).toEqual({ failed: needsParentheses(name) });
  });

  it.each([
    ['\\ln2', ln(2)],
    ['\\ln2\\cdot3', ln(6)],
    ['\\ln2\\left(3\\right)', ln(6)],
    ['\\ln2\\pi', ln(2 * PI)],
    ['\\ln2\\sqrt{3}', ln(2 * sqrt(3))],
    ['\\ln2+\\ln3', ln(2) + ln(3)],
    ['\\sin2-\\sin3', sin(2) - sin(3)],
    ['\\frac{\\ln2}{\\ln3}', ln(2) / ln(3)],
    ['\\ln\\left(2\\right)\\ln7', ln(2) * ln(7)],
    ['\\left(\\ln2\\right)\\ln7', ln(2) * ln(7)],
    ['\\ln\\left(\\ln5\\right)', ln(ln(5))],
    ['\\sin^{2}\\left(2\\right)\\cos3', sin(2) ** 2 * cos(3)],
    ['\\log_{\\ln2}5', ln(5) / ln(ln(2))],
  ])('works in any other: %s', (latex, expected) => {
    expect(evaluate(latex)).toMatchObject({ display: formatNumber(expected) });
  });

  it('is an error at once, as more typing would not mend it', () => {
    const row = { id: 1, latex: '\\ln2\\ln7', committed: false };
    const [result] = evaluateRows([row], { angle: 'RAD', numbers: 'REAL', numberFormat: 'DEC' });
    expect(result).toEqual({ result: 'error', source: 'error', reason: needsParentheses('ln') });
  });

  it('may use the row above', () => {
    const rows = ['3', '\\ln2\\operatorname{ans}'].map((latex, id) => ({ id, latex, committed: true }));
    const [, result] = evaluateRows(rows, { angle: 'RAD', numbers: 'REAL', numberFormat: 'DEC' });
    expect(result.result).toBe(formatNumber(ln(6)));
  });
});
