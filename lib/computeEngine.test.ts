import { describe, expect, it } from 'vitest';
import { tryComputeEngine } from './computeEngine';

const rad = (latex: string) => tryComputeEngine(latex, 'RAD');
const deg = (latex: string) => tryComputeEngine(latex, 'DEG');

describe('tryComputeEngine', () => {
  describe('arithmetic', () => {
    it.each([
      ['1+2', '3'],
      ['2\\times3', '6'],
      ['2^{10}', '1024'],
      ['5!', '120'],
      ['\\operatorname{floor}(2.7)', '2'],
    ])('%s = %s', (latex, expected) => {
      expect(rad(latex)).toBe(expected);
    });

    it('trims floating-point noise', () => {
      expect(rad('0.1+0.2')).toBe('0.3');
    });

    it('rounds to 10 significant digits', () => {
      expect(rad('\\frac{1}{3}')).toBe('0.3333333333');
      expect(rad('\\sqrt{2}')).toBe('1.414213562');
    });

    it('evaluates constants', () => {
      expect(rad('\\pi')).toBe('3.141592654');
      expect(rad('e')).toBe('2.718281828');
    });
  });

  describe('angle mode', () => {
    it('reads trig arguments as degrees in DEG mode', () => {
      expect(deg('\\sin(90)')).toBe('1');
      expect(deg('\\cos(180)')).toBe('-1');
      expect(deg('\\tan(45)')).toBe('1');
    });

    it('reads trig arguments as radians in RAD mode', () => {
      expect(rad('\\sin(90)')).toBe('0.8939966636');
      expect(rad('\\cos(\\pi)')).toBe('-1');
    });

    it('does not leak the angle mode between calls', () => {
      expect(deg('\\sin(90)')).toBe('1');
      expect(rad('\\sin(90)')).toBe('0.8939966636');
      expect(deg('\\sin(90)')).toBe('1');
    });
  });

  describe('custom functions', () => {
    it('computes combinations and permutations', () => {
      expect(rad('\\operatorname{nCr}(5,2)')).toBe('10');
      expect(rad('\\operatorname{nPr}(5,2)')).toBe('20');
    });

    it('is undefined for nCr when r > n', () => {
      expect(rad('\\operatorname{nCr}(2,5)')).toBe('Undefined');
    });

    it('computes sample and population standard deviation', () => {
      const data = '2,4,4,4,5,5,7,9';
      expect(rad(`\\operatorname{stdev}(${data})`)).toBe('2.138089935');
      expect(rad(`\\operatorname{stdevp}(${data})`)).toBe('2');
    });

    it('is undefined for sample stdev of a single value', () => {
      expect(rad('\\operatorname{stdev}(3)')).toBe('Undefined');
    });

    describe('round', () => {
      it.each([
        ['3.7', '4'],
        ['2.5', '3'],
        ['-2.5', '-3'],
      ])('rounds %s to the nearest integer, halves away from zero', (value, expected) => {
        expect(rad(`\\operatorname{round}(${value})`)).toBe(expected);
      });

      it.each([
        ['3.14159', '2', '3.14'],
        ['2.675', '2', '2.68'],
        ['1.005', '2', '1.01'],
        ['-1.005', '2', '-1.01'],
        ['1234.5', '-2', '1200'],
        ['3.7', '0', '4'],
      ])('rounds %s to %s places as %s', (value, places, expected) => {
        expect(rad(`\\operatorname{round}(${value},${places})`)).toBe(expected);
      });

      it('accepts the \\left( \\right) form MathQuill emits', () => {
        expect(rad('\\operatorname{round}\\left(3.14159,2\\right)')).toBe('3.14');
      });

      it('stays symbolic for a variable, like floor', () => {
        expect(rad('\\operatorname{round}(x)')).toBe('\\mathrm{round}(x)');
        expect(rad('\\operatorname{floor}(x)')).toBe('\\lfloor x\\rfloor');
      });

      it('leaves the value as it is for places beyond double precision', () => {
        expect(rad('\\operatorname{round}(1.5,400)')).toBe('1.5');
      });

      it('rejects non-integer places', () => {
        expect(rad('\\operatorname{round}(3.14159,2.5)')).toBeNull();
      });
    });

    it('computes the mean', () => {
      expect(rad('\\operatorname{mean}(1,2,3)')).toBe('2');
    });
  });

  describe('undefined and invalid input', () => {
    it('returns Undefined for division by zero and log of zero', () => {
      expect(rad('\\frac{1}{0}')).toBe('Undefined');
      expect(rad('\\ln(0)')).toBe('Undefined');
    });

    it('returns null for incomplete expressions', () => {
      expect(rad('1+')).toBeNull();
      expect(rad('\\frac{')).toBeNull();
    });
  });

  it('returns symbolic results as LaTeX', () => {
    expect(rad('x+1')).toBe('x+1');
  });
});
