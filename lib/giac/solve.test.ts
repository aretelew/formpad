import { describe, expect, it } from 'vitest';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { readSolution, solveCommand } from './solve';

describe('solveCommand', () => {
  const ce = new ComputeEngine();

  it('asks for each root in LaTeX, as found, then the roots as decimals', () => {
    expect(solveCommand(ce.parse('2x=1').json, 'x')).toBe(
      '(S->[map(S,r->latex(r)),evalf(S)])(solve(((2)*(v_x))=(1),v_x))'
    );
  });

  it('is null where the equation can’t be written in Giac', () => {
    expect(solveCommand(ce.parse('x^{2}>4').json, 'x')).toBeNull();
    expect(solveCommand(ce.parse('x=1').json, 'Pi')).toBeNull();
  });
});

describe('readSolution', () => {
  it('reads each root, exact where Giac found it exactly, smallest first', () => {
    expect(readSolution('[["3","-\\sqrt{2}"],list[3.0,-1.41421356237]]')).toEqual({
      roots: [
        { value: -1.41421356237, latex: '-\\sqrt{2}' },
        { value: 3, latex: '3' },
      ],
    });
    expect(readSolution('[[],[]]')).toEqual({ roots: [] });
  });

  it('reads Giac’s negative numbers, \\mathrm{-2}, as LaTeX', () => {
    expect(readSolution('[["\\frac{\\mathrm{-2}}{3}"],list[-0.666666666667]]')).toEqual({
      roots: [{ value: -0.666666666667, latex: '\\frac{{-2}}{3}' }],
    });
  });

  it('keeps exact roots as they are, however small', () => {
    expect(readSolution('[["\\frac{1}{1000000000000}","1"],list[1e-12,1.0]]')).toEqual({
      roots: [
        { value: 1e-12, latex: '\\frac{1}{1000000000000}' },
        { value: 1, latex: '1' },
      ],
    });
  });

  it('gives a root found numerically no exact form, and drops its noise', () => {
    const found = ['-359.999999999', '-270.0', '4.85791564534e-13', '90.0'];
    const output = `[[${found.map((root) => `"${root}"`).join(',')}],list[${found.join(',')}]]`;
    expect(readSolution(output)).toEqual({
      roots: [-359.999999999, -270, 0, 90].map((value) => ({ value, latex: null })),
    });
    expect(readSolution('[["3.0","-1.0","3.00000000001"],list[3.0,-1.0,3.00000000001]]')).toEqual({
      roots: [-1, 3].map((value) => ({ value, latex: null })),
    });
    // Of two copies of a root, the symbolic one is kept.
    expect(readSolution('[["1.0","1"],list[1.0,1.0]]')).toEqual({ roots: [{ value: 1, latex: '1' }] });
  });

  it('fails on an error, or anything that is not a number', () => {
    expect(readSolution('GIAC_ERROR: Unable to isolate function floor')).toEqual({ failed: 'unsolved' });
    expect(readSolution('[["v_x"],list[v_x]]')).toEqual({ failed: 'unsolved' });
    expect(readSolution('list[2.0]')).toEqual({ failed: 'unsolved' });
  });

  it('says why: too large, too slow, or Giac not loaded', () => {
    const reason = (output: string) => {
      const solution = readSolution(output);
      return 'failed' in solution ? solution.failed : null;
    };
    expect(reason('GIAC_ERROR: RuntimeError: memory access out of bounds')).toBe('too-large');
    expect(reason('GIAC_ERROR: RuntimeError: table index is out of bounds')).toBe('too-large');
    expect(reason('[["x"],list[0.253740195858e346]]')).toBe('too-large');
    expect(reason('GIAC_ERROR: User interrupt')).toBe('timed-out');
    expect(reason('GIAC_ERROR: The solver took too long.')).toBe('timed-out');
    expect(reason('GIAC_ERROR: TypeError: Failed to fetch dynamically imported module')).toBe('unavailable');
    expect(reason('GIAC_ERROR: The solver failed to start.')).toBe('unavailable');
  });
});
