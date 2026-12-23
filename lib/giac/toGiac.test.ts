import { describe, expect, it } from 'vitest';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { toGiac, Untranslatable } from './toGiac';

const ce = new ComputeEngine();
const giac = (latex: string, variable = 'x') => toGiac(ce.parse(latex).json, variable).giac;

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

  it('writes the real nth root, e to a power as exp, and the constants', () => {
    expect(giac('\\sqrt[3]{x}')).toBe('surd((v_x),(3))');
    expect(giac('e^{x}')).toBe('exp(v_x)');
    expect(giac('\\pi x')).toBe('(pi)*(v_x)');
    expect(giac('x=\\tau')).toBe('(v_x)=(2*pi)');
  });

  it('writes decimals as the exact fractions they are', () => {
    expect(giac('0.1x')).toBe('(1/10)*(v_x)');
    expect(giac('-2.50')).toBe('-25/10');
    expect(giac('2^{0.5}')).toBe('(2)^(5/10)');
    expect(giac('0.0000001x')).toBe('(1/10000000)*(v_x)');
  });

  it('writes complex numbers', () => {
    expect(giac('x=2-3i')).toBe('(v_x)=((2)+(-3)*i)');
  });

  it('prefixes the variable, so it can’t mean one of Giac’s names', () => {
    expect(toGiac(ce.parse('x_{1}+e').json, 'x_1')).toEqual({ giac: '(v_x_1)+(e)', name: 'v_x_1' });
    expect(giac('D', 'D')).toBe('v_D');
  });

  it('refuses any symbol but the variable and the constants it knows', () => {
    expect(() => giac('ax=1')).toThrow(Untranslatable);
    expect(() => giac('x=1', 'Pi')).toThrow(Untranslatable);
  });

  it('refuses what it has no entry for', () => {
    for (const latex of ['x^{2}>4', '\\operatorname{round}\\left(x\\right)', '\\infty']) {
      expect(() => giac(latex), latex).toThrow(Untranslatable);
    }
  });
});
