import { describe, expect, it } from 'vitest';
import { DESMOS_FUNCTIONS, gamma } from './desmosFunctions';

const call = (name: string, ...args: number[]) => DESMOS_FUNCTIONS[name].evaluate(...args);

describe('gamma', () => {
  it.each([
    [5, 24],
    [1, 1],
    [0.5, Math.sqrt(Math.PI)],
    [-0.5, -2 * Math.sqrt(Math.PI)],
  ])('Γ(%s) = %s', (x, expected) => {
    expect(gamma(x)).toBeCloseTo(expected, 12);
  });
});

describe('DESMOS_FUNCTIONS', () => {
  it('gives NaN where Desmos is undefined', () => {
    expect(call('Factorial', -1)).toBeNaN();
    expect(call('nCr', 2, 5)).toBeNaN();
    expect(call('stdev', 3)).toBeNaN();
  });

  it('gives angles in radians, marked for conversion', () => {
    expect(call('arccot', 1)).toBeCloseTo(Math.PI / 4, 15);
    expect(DESMOS_FUNCTIONS.arccot.returnsAngle).toBe(true);
    expect(DESMOS_FUNCTIONS.Sinh.returnsAngle).toBeUndefined();
  });

  it('rounds to the given places', () => {
    expect(call('Round', 1.005, 2)).toBe(1.01);
    expect(call('Round', 1250, -2)).toBe(1300);
    expect(call('Round', -2.5)).toBe(-3);
  });
});
