import { describe, expect, it } from 'vitest';
import { readRoots } from './roots';

describe('readRoots', () => {
  it('reads a list of numbers', () => {
    expect(readRoots('list[2.0,3.0]')).toEqual({ roots: [2, 3] });
    expect(readRoots('[]')).toEqual({ roots: [] });
    expect(readRoots('list[-1e+15,1e+15]')).toEqual({ roots: [-1e15, 1e15] });
  });

  it('sorts the roots and drops repeats', () => {
    expect(readRoots('list[3.0,-1.0,3.00000000001]')).toEqual({ roots: [-1, 3] });
  });

  it('makes 0 of a root that is noise next to the others', () => {
    expect(readRoots('list[-359.999999999,-270.0,4.85791564534e-13,90.0]')).toEqual({
      roots: [-359.999999999, -270, 0, 90],
    });
  });

  it('keeps a tiny root that is alone', () => {
    expect(readRoots('list[1e-12]')).toEqual({ roots: [1e-12] });
  });

  it('fails on an error, or anything that is not a number', () => {
    expect(readRoots('GIAC_ERROR: Unable to isolate function floor')).toEqual({
      error: 'Unable to isolate function floor',
    });
    expect(readRoots('list[v_x]')).toHaveProperty('error');
    expect(readRoots('list[exp(LambertW(1.6))]')).toHaveProperty('error');
  });
});
