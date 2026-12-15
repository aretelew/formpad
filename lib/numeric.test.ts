import { describe, expect, it } from 'vitest';
import { integrate, limit } from './numeric';

describe('integrate', () => {
  it('is exact for polynomials', () => {
    expect(integrate((x) => x ** 2, 0, 1)).toBeCloseTo(1 / 3, 14);
    expect(integrate((x) => x ** 5 - x, -2, 3)).toBeCloseTo(3 ** 6 / 6 - 2 ** 6 / 6 - 2.5, 10);
  });

  it('handles smooth functions with no closed form', () => {
    expect(integrate((x) => Math.exp(x * x), 0, 1)).toBeCloseTo(1.4626517459071817, 12);
  });

  it('flips the sign when the bounds are reversed, and is 0 over no range', () => {
    expect(integrate((x) => x, 1, 0)).toBeCloseTo(-0.5, 14);
    expect(integrate((x) => x, 2, 2)).toBe(0);
  });

  it('takes infinite bounds', () => {
    expect(integrate((x) => Math.exp(-x), 0, Infinity)).toBeCloseTo(1, 8);
    expect(integrate((x) => Math.exp(x), -Infinity, 0)).toBeCloseTo(1, 8);
    expect(integrate((x) => Math.exp(-x * x), -Infinity, Infinity)).toBeCloseTo(Math.sqrt(Math.PI), 8);
    expect(integrate((x) => 1 / (1 + x * x), 0, Infinity)).toBeCloseTo(Math.PI / 2, 8);
  });

  it('is NaN for an integral that diverges at infinity', () => {
    expect(integrate((x) => 1 / x, 1, Infinity)).toBeNaN();
  });

  it('is NaN where the function has no value', () => {
    expect(integrate(() => NaN, 0, 1)).toBeNaN();
    expect(integrate((x) => 1 / (x - 0.5), 0, 1)).toBeNaN();
  });
});

describe('limit', () => {
  it('takes a limit where the function has no value', () => {
    expect(limit((x) => Math.sin(x) / x, 0)).toBeCloseTo(1, 10);
    expect(limit((x) => (x * x - 4) / (x - 2), 2)).toBeCloseTo(4, 10);
  });

  it('is the value where the function is continuous', () => {
    expect(limit((x) => x ** 2, 3)).toBeCloseTo(9, 10);
  });

  it('takes limits at infinity', () => {
    expect(limit((x) => 1 / x, Infinity)).toBeCloseTo(0, 10);
    expect(limit((x) => (1 + 1 / x) ** x, Infinity)).toBeCloseTo(Math.E, 9);
    expect(limit((x) => Math.exp(x), -Infinity)).toBeCloseTo(0, 10);
  });

  it('is NaN where the sides differ or the function keeps oscillating', () => {
    expect(limit((x) => Math.sign(x), 0)).toBeNaN();
    expect(limit((x) => 1 / x, 0)).toBeNaN();
    expect(limit((x) => Math.sin(x), Infinity)).toBeNaN();
  });
});
