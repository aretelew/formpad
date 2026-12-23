import { describe, expect, it } from 'vitest';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { readSolution, solveCommands } from './solve';

// Reads Giac's text, as an answer it gave, with each root's parts written out.
const read = (output: string) => {
  const solution = readSolution({ output });
  if ('failed' in solution) return solution;
  return { roots: solution.roots.map(({ re, im, latex }) => ({ re: String(re), im: String(im), latex })) };
};

describe('solveCommands', () => {
  const ce = new ComputeEngine();

  it('asks for each root in LaTeX, as found, then its parts as decimals', () => {
    expect(solveCommands(ce.parse('2x=1').json, 'x', 'REAL')).toEqual([
      '(S->[map(S,r->latex(r)),map(evalf(S),re),map(evalf(S),im)])(solve(((2)*(v_x))=(1),v_x))',
    ]);
  });

  it('asks for complex roots first, where they are wanted', () => {
    const solvers = solveCommands(ce.parse('2x=1').json, 'x', 'COMPLEX').map((command) => /\((c?solve)\(/.exec(command)?.[1]);
    expect(solvers).toEqual(['csolve', 'solve']);
  });

  it('are none where the equation can’t be written in Giac', () => {
    expect(solveCommands(ce.parse('x^{2}>4').json, 'x', 'REAL')).toEqual([]);
    expect(solveCommands(ce.parse('x=1').json, 'Pi', 'REAL')).toEqual([]);
  });
});

describe('readSolution', () => {
  it('reads each root, exact where Giac found it exactly, smallest first', () => {
    expect(read('[["3","-\\sqrt{2}"],[3.0,-1.41421356237],[0,0]]')).toEqual({
      roots: [
        { re: '-1.41421356237', im: '0', latex: '-\\sqrt{2}' },
        { re: '3', im: '0', latex: '3' },
      ],
    });
    expect(read('[[],[],[]]')).toEqual({ roots: [] });
  });

  it('reads Giac’s negative numbers, \\mathrm{-2}, as LaTeX', () => {
    expect(read('[["\\frac{\\mathrm{-2}}{3}"],[-0.666666666667],[0]]')).toEqual({
      roots: [{ re: '-0.666666666667', im: '0', latex: '\\frac{{-2}}{3}' }],
    });
  });

  it('keeps exact roots as they are, however small', () => {
    expect(read('[["\\frac{1}{1000000000000}","1"],[1e-12,1.0],[0,0]]')).toEqual({
      roots: [
        { re: '1e-12', im: '0', latex: '\\frac{1}{1000000000000}' },
        { re: '1', im: '0', latex: '1' },
      ],
    });
  });

  it('gives a root found numerically no exact form, and drops its noise', () => {
    const found = ['-359.999999999', '-270.0', '4.85791564534e-13', '90.0'];
    const output = `[[${found.map((root) => `"${root}"`).join(',')}],[${found.join(',')}],[0,0,0,0]]`;
    expect(read(output)).toEqual({
      roots: [-359.999999999, -270, 0, 90].map((re) => ({ re: String(re), im: '0', latex: null })),
    });
    expect(read('[["3.0","-1.0","3.00000000001"],[3.0,-1.0,3.00000000001],[0,0,0]]')).toEqual({
      roots: [-1, 3].map((re) => ({ re: String(re), im: '0', latex: null })),
    });
    // Of two copies of a root, the symbolic one is kept.
    expect(read('[["1.0","1"],[1.0,1.0],[0,0]]')).toEqual({ roots: [{ re: '1', im: '0', latex: '1' }] });
  });

  it('reads complex roots, without the noise in either part', () => {
    expect(read('[["2","i","-i"],[2.0,0.0,1e-17],[0,1.0,-1.0]]')).toEqual({
      roots: [
        { re: '0', im: '-1', latex: '-i' },
        { re: '0', im: '1', latex: 'i' },
        { re: '2', im: '0', latex: '2' },
      ],
    });
    // A pair stays in order where rounding tells its real parts apart.
    expect(read('[["0.5+2.0*i","0.5-2.0*i"],[0.5,0.500000000001],[2.0,-2.0]]')).toEqual({
      roots: [
        { re: '0.500000000001', im: '-2', latex: null },
        { re: '0.5', im: '2', latex: null },
      ],
    });
  });

  it('reads roots past the largest JavaScript number', () => {
    expect(read('[["x","0.5e-400"],[0.253740195858e346,0.5e-400],[0,0]]')).toEqual({
      roots: [
        { re: '0', im: '0', latex: null },
        { re: '2.53740195858e+345', im: '0', latex: 'x' },
      ],
    });
  });

  it('fails on an error, or anything that is not a number', () => {
    expect(read('GIAC_ERROR: Unable to isolate function floor')).toEqual({ failed: 'unsolved' });
    expect(read('[["v_x"],[v_x],[0]]')).toEqual({ failed: 'unsolved' });
    expect(read('list[2.0]')).toEqual({ failed: 'unsolved' });
  });

  it('says why: too large, too slow, or Giac not loaded', () => {
    expect(readSolution({ fault: 'crash' })).toEqual({ failed: 'too-large' });
    expect(readSolution({ fault: 'stuck' })).toEqual({ failed: 'timed-out' });
    expect(readSolution({ fault: 'load' })).toEqual({ failed: 'unavailable' });
    expect(read('GIAC_ERROR: User interrupt')).toEqual({ failed: 'timed-out' });
  });
});
