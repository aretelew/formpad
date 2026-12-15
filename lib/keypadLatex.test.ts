import { describe, expect, it } from 'vitest';
import { isStillTyping, toComputeEngineLatex } from './keypadLatex';

describe('isStillTyping', () => {
  it.each([
    ['x^{ }'],
    ['\\int_{ }^{ }d'],
    ['\\int_{0}^{ }x\\,dx'],
    ['\\int_{0}^{1}x\\,d'],
    ['\\frac{d}{d}'],
    ['\\frac{\\partial}{\\partial}'],
    ['lim_{ }'],
    ['\\sum_{ }^{ }'],
    ['\\operatorname{nCr}\\left(5\\right)'],
  ])('is true for %s', (latex) => {
    expect(isStillTyping(latex)).toBe(true);
  });

  it.each([
    ['1+2'],
    ['\\int_{ }^{ }x^{2}dx'],
    ['\\frac{d}{dx}x^{2}'],
    ['lim_{x\\to0}\\frac{\\sin\\left(x\\right)}{x}'],
    ['\\operatorname{nCr}\\left(5,2\\right)'],
  ])('is false for %s', (latex) => {
    expect(isStillTyping(latex)).toBe(false);
  });
});

describe('toComputeEngineLatex', () => {
  it.each([
    ['5\\%\\operatorname{of}20', '5\\%\\cdot 20'],
    ['\\int_{ }^{ }x\\,dx', '\\int x\\,dx'],
    ['lim_{x\\to0}x', '\\lim_{x\\to0}x'],
    ['\\lim_{x\\to0}x', '\\lim_{x\\to0}x'],
  ])('rewrites %s as %s', (latex, expected) => {
    expect(toComputeEngineLatex(latex)).toBe(expected);
  });
});
