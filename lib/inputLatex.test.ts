import { describe, expect, it } from 'vitest';
import { isStillTyping, toComputeEngineLatex, upgradeLatex } from './inputLatex';

describe('isStillTyping', () => {
  it.each([
    ['x^{ }'],
    ['\\int_{ }^{ }d'],
    ['\\int_{0}^{ }x\\,dx'],
    ['\\int_{0}^{1}x\\,d'],
    ['\\int x\\,d'],
    ['\\frac{d}{d}'],
    ['\\frac{\\partial}{\\partial}'],
    ['\\frac{d^{2}}{d^{2}}x^{3}'],
    ['\\frac{d^{3}}{d^{3}}x^{5}'],
    ['\\frac{d^{10}}{d^{10}}'],
    ['\\frac{\\partial^{3}}{\\partial^{3}}x^{3}y'],
    ['\\frac{d^{ }}{d^{ }}'],
    ['\\lim_{ }'],
    ['\\lim_{\\to}'],
    ['\\lim_{x\\to}x'],
    ['\\lim_{\\to0}x'],
    ['\\sum_{ }^{ }'],
    ['\\operatorname{nCr}\\left(5\\right)'],
    ['\\sin\\left(\\right)'],
    ['\\left[ \\right]'],
  ])('is true for %s', (latex) => {
    expect(isStillTyping(latex)).toBe(true);
  });

  it.each([
    ['1+2'],
    ['\\int_{ }^{ }x^{2}dx'],
    ['\\int x^{2}dx'],
    ['\\frac{d}{dx}x^{2}'],
    ['\\frac{d^{3}}{dx^{3}}x^{5}'],
    ['\\frac{\\partial^{3}}{\\partial x^{3}}x^{3}y'],
    ['\\lim_{x\\to0}\\frac{\\sin\\left(x\\right)}{x}'],
    ['\\operatorname{nCr}\\left(5,2\\right)'],
  ])('is false for %s', (latex) => {
    expect(isStillTyping(latex)).toBe(false);
  });
});

describe('upgradeLatex', () => {
  it.each([
    ['lim_{x\\to0}x', '\\lim_{x\\to0}x'],
    ['2lim_{x\\to0}x+lim_{x\\to1}x', '2\\lim_{x\\to0}x+\\lim_{x\\to1}x'],
    ['\\lim_{x\\to0}x', '\\lim_{x\\to0}x'],
    ['x_{lim}', 'x_{lim}'],
  ])('turns %s into %s', (saved, expected) => {
    expect(upgradeLatex(saved)).toBe(expected);
  });
});

describe('toComputeEngineLatex', () => {
  it.each([
    ['5\\%\\operatorname{of}20', '{5}\\%\\cdot 20'],
    ['\\int_{ }^{ }x\\,dx', '\\int x\\,dx'],
    ['\\lim_{x\\to0}x', '\\lim_{x\\to0}x'],
  ])('rewrites %s as %s', (latex, expected) => {
    expect(toComputeEngineLatex(latex)).toBe(expected);
  });
});
