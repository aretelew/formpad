import { describe, expect, it } from 'vitest';
import { DESMOS_FUNCTIONS } from './desmosFunctions';

const call = (name: string, ...args: number[]) => DESMOS_FUNCTIONS[name].evaluate(...args);

describe('DESMOS_FUNCTIONS', () => {
  it('gives NaN where Desmos is undefined', () => {
    expect(call('stdev', 3)).toBeNaN();
  });

  it('rounds to the given places', () => {
    expect(call('Round', 1.005, 2)).toBe(1.01);
    expect(call('Round', 1250, -2)).toBe(1300);
    expect(call('Round', -2.5)).toBe(-3);
  });
});
