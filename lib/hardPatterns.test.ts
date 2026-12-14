import { describe, expect, it } from 'vitest';
import { isKnownHard } from './hardPatterns';

describe('isKnownHard', () => {
  it.each([
    ['\\int_0^1 x\\,dx'],
    ['\\sum_{i=1}^{10} i'],
    ['\\prod_{i=1}^{5} i'],
    ['\\frac{d}{dx}x^2'],
    ['\\lim_{x\\to0}\\frac{\\sin x}{x}'],
    ['\\infty'],
    ['solve(x^2=4, x)'],
    ['\\operatorname{solve}(x^2=4, x)'],
    ['\\begin{cases}x&x>0\\\\0&x\\le0\\end{cases}'],
  ])('flags %s', (latex) => {
    expect(isKnownHard(latex)).toBe(true);
  });

  it.each([
    ['1+2'],
    ['\\frac{1}{2}'],
    ['\\sin(90)'],
    ['\\operatorname{nCr}(5,2)'],
    ['\\sqrt{2}'],
    // "solve" must be a whole word
    ['resolved'],
  ])('does not flag %s', (latex) => {
    expect(isKnownHard(latex)).toBe(false);
  });
});
