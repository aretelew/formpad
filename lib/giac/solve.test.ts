import { describe, expect, it } from 'vitest';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { readSolution, solveCommand } from './solve';

describe('solveCommand', () => {
  const ce = new ComputeEngine();

  it('asks for the roots as found, then as decimals', () => {
    expect(solveCommand(ce.parse('2x=1').json, 'x')).toBe('(S->[S,evalf(S)])(solve(((2)*(v_x))=(1),v_x))');
  });

  it('is null where the equation can’t be written in Giac', () => {
    expect(solveCommand(ce.parse('x^{2}>4').json, 'x')).toBeNull();
    expect(solveCommand(ce.parse('x=1').json, 'Pi')).toBeNull();
  });
});

describe('readSolution', () => {
  it('reads the decimals, smallest first', () => {
    expect(readSolution('[list[3,-√2],list[3.0,-1.41421356237]]')).toEqual({ roots: [-1.41421356237, 3] });
    expect(readSolution('[[],[]]')).toEqual({ roots: [] });
    expect(readSolution('[list[-10^15,10^15],list[-1e+15,1e+15]]')).toEqual({ roots: [-1e15, 1e15] });
  });

  it('keeps exact roots as they are, however small', () => {
    expect(readSolution('[list[1/1000000000000,1],list[1e-12,1.0]]')).toEqual({ roots: [1e-12, 1] });
  });

  it('drops the noise of roots found numerically', () => {
    const found = 'list[-359.999999999,-270.0,4.85791564534e-13,90.0]';
    expect(readSolution(`[${found},${found}]`)).toEqual({ roots: [-359.999999999, -270, 0, 90] });
    const repeated = 'list[3.0,-1.0,3.00000000001]';
    expect(readSolution(`[${repeated},${repeated}]`)).toEqual({ roots: [-1, 3] });
  });

  it('fails on an error, or anything that is not a number', () => {
    expect(readSolution('GIAC_ERROR: Unable to isolate function floor')).toEqual({
      error: 'Unable to isolate function floor',
    });
    expect(readSolution('[list[v_x],list[v_x]]')).toHaveProperty('error');
    expect(readSolution('list[2.0]')).toHaveProperty('error');
  });
});
