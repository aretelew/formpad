import { describe, expect, it } from 'vitest';
import { isKnownHard } from './hardPatterns';

describe('isKnownHard', () => {
  it.each([
    ['\\sum_{n=1}^{\\infty}\\frac{1}{n^{2}}'],
    ['\\prod_{n=1}^{\\infty}\\left(1+\\frac{1}{n^{2}}\\right)'],
    ['\\begin{cases}x&x>0\\\\0&x\\le0\\end{cases}'],
  ])('flags %s', (latex) => {
    expect(isKnownHard(latex)).toBe(true);
  });

  it.each([
    ['1+2'],
    ['\\sqrt{2}'],
    // Calculus the CE handles, with ∞ where it gets it right.
    ['\\int_{0}^{\\infty}e^{-x}dx'],
    ['\\sum_{n=1}^{10}n'],
    ['\\frac{d}{dx}x^{2}'],
    ['lim_{x\\to\\infty}\\frac{1}{x}'],
    ['\\operatorname{solve}\\left(x^{2}=4,x\\right)'],
  ])('does not flag %s', (latex) => {
    expect(isKnownHard(latex)).toBe(false);
  });
});
