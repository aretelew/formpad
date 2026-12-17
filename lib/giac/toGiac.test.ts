import { describe, expect, it } from 'vitest';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { solveCommand, toGiac, Untranslatable } from './toGiac';

const ce = new ComputeEngine();
const giac = (latex: string) => toGiac(ce.parse(latex).json);

describe('toGiac', () => {
  it('writes operators and functions in Giac syntax', () => {
    expect(giac('\\tan^{-1}\\left(2x\\right)=45')).toBe('(atan((2)*(v_x)))=(45)');
    expect(giac('x^{2}-5x+6=0')).toBe('(((v_x)^(2))+((-5)*(v_x))+(6))=(0)');
    expect(giac('\\left|x-2\\right|=3')).toBe('(abs((v_x)+(-2)))=(3)');
  });

  it('writes log as log10: Giac’s log is the natural logarithm', () => {
    expect(giac('\\log\\left(x\\right)')).toBe('log10(v_x)');
    expect(giac('\\ln\\left(x\\right)')).toBe('ln(v_x)');
    expect(giac('\\log_{2}\\left(x\\right)')).toBe('logb((v_x),(2))');
  });

  it('writes the real nth root, and e to a power as exp', () => {
    expect(giac('\\sqrt[3]{x}')).toBe('surd((v_x),(3))');
    expect(giac('e^{x}')).toBe('exp(v_x)');
    expect(giac('\\pi x')).toBe('(pi)*(v_x)');
  });

  it('writes decimals as the exact fractions they are', () => {
    expect(giac('0.1x')).toBe('(1/10)*(v_x)');
    expect(giac('-2.50')).toBe('-25/10');
    expect(giac('2^{0.5}')).toBe('(2)^(5/10)');
  });

  it('prefixes the user’s names, so none means one of Giac’s', () => {
    expect(giac('x_{1}+e')).toBe('(v_x_1)+(e)');
    expect(giac('D')).toBe('v_D');
  });

  it('refuses what it has no entry for', () => {
    for (const latex of ['x^{2}>4', '\\operatorname{round}\\left(x\\right)', 'i x', '\\infty']) {
      expect(() => giac(latex), latex).toThrow(Untranslatable);
    }
  });

  it('writes the solve command, or null where it can’t', () => {
    expect(solveCommand(ce.parse('2x=1').json, 'x')).toBe('evalf(solve(((2)*(v_x))=(1),v_x))');
    expect(solveCommand(ce.parse('x^{2}>4').json, 'x')).toBeNull();
    expect(solveCommand(ce.parse('x=1').json, 'Pi')).toBeNull();
  });
});
