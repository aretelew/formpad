import { describe, expect, it } from 'vitest';
import { evaluateLatex, formatNumber } from './computeEngine';

const value = (latex: string) => {
  const answer = evaluateLatex(latex, { angle: 'RAD', numbers: 'REAL' });
  return answer && typeof answer === 'object' && 'display' in answer ? answer.display : answer;
};
const { log: ln, log2, log10, sin, exp, cosh, asinh, sqrt } = Math;

describe('functions without parentheses', () => {
  it.each([
    ['\\ln2\\ln7', ln(2) * ln(7)],
    ['5\\ln2\\ln7\\ln3', 5 * ln(2) * ln(7) * ln(3)],
    ['\\ln2\\cdot\\ln7', ln(2) * ln(7)],
    ['\\sin2\\ln3', sin(2) * ln(3)],
    ['\\ln2\\sin3', ln(2) * sin(3)],
    ['\\log_{2}5\\log7', log2(5) * log10(7)],
    ['\\ln^{2}5\\ln7', ln(5) ** 2 * ln(7)],
    ['\\exp2\\ln3', exp(2) * ln(3)],
    ['\\ln2\\operatorname{sech}3', ln(2) / cosh(3)],
    ['\\operatorname{arcsinh}2\\ln3', asinh(2) * ln(3)],
    ['\\ln2\\ln7+1', ln(2) * ln(7) + 1],
  ])('end at the next one: %s', (latex, expected) => {
    expect(value(latex)).toBe(formatNumber(expected));
  });

  it.each([
    ['\\ln\\ln5', ln(ln(5))],
    ['\\sin\\ln2', sin(ln(2))],
    ['\\sin^{2}\\ln3', sin(ln(3)) ** 2],
    ['\\ln\\sin2\\ln3', ln(sin(2)) * ln(3)],
    ['\\ln\\left(2\\ln7\\right)', ln(2 * ln(7))],
    ['\\ln\\frac{2\\ln7}{3}', ln((2 * ln(7)) / 3)],
    ['\\ln2\\pi', ln(2 * Math.PI)],
    ['\\ln2\\sqrt{3}', ln(2 * sqrt(3))],
    ['\\ln2\\cdot3', ln(6)],
  ])('take all else: %s', (latex, expected) => {
    expect(value(latex)).toBe(formatNumber(expected));
  });
});
