import { describe, expect, it } from 'vitest';
import { functionOperatorNames, getFunctionParameterHint as hint, getParameterHint, parameterHintLatex } from './functionHints';

describe('getFunctionParameterHint', () => {
  it('returns null for empty or unrelated input', () => {
    expect(hint('')).toBeNull();
    expect(hint('   ')).toBeNull();
    expect(hint('1+2')).toBeNull();
  });

  it('does not hint on a partial function name', () => {
    expect(hint('n')).toBeNull();
    expect(hint('nC')).toBeNull();
  });

  describe('after the full function name', () => {
    it('hints the full parameter list', () => {
      expect(hint('nCr')).toBe('(n, r)');
      expect(hint('stdev')).toBe('(value1, value2)');
    });

    it('works with \\operatorname, as MathQuill emits it', () => {
      expect(hint('\\operatorname{nCr}')).toBe('(n, r)');
      expect(hint('\\operatorname{floor}')).toBe('(value)');
    });

    it('ignores case', () => {
      expect(hint('NCR')).toBe('(n, r)');
    });
  });

  describe('inside the call', () => {
    it('hints every parameter while the parentheses are empty', () => {
      expect(hint('nCr(')).toBe('n, r)');
      expect(hint('\\operatorname{nCr}\\left(\\right)')).toBe('n, r)');
    });

    it('hints a one-parameter function while its parentheses are empty', () => {
      expect(hint('floor(')).toBe('value)');
      expect(hint('\\operatorname{floor}\\left(\\right)')).toBe('value)');
      expect(hint('2+\\operatorname{ceil}\\left(\\right)')).toBe('value)');
    });

    it('stops hinting a one-parameter function once its argument is typed', () => {
      expect(hint('\\operatorname{floor}\\left(2\\right)')).toBeNull();
      expect(hint('floor(2.7)')).toBeNull();
    });

    it('hints the remaining parameters once the first is typed', () => {
      expect(hint('nCr(5')).toBe(', r)');
      expect(hint('\\operatorname{nCr}\\left(5\\right)')).toBe(', r)');
      expect(hint('solve(x=1')).toBe(', variable)');
    });

    it('stops hinting once all parameters are separated', () => {
      expect(hint('\\operatorname{nCr}\\left(5,\\right)')).toBeNull();
      expect(hint('\\operatorname{nCr}\\left(5,2\\right)')).toBeNull();
      expect(hint('nCr(5,2)')).toBeNull();
    });

    it('stops hinting for variadic calls with more arguments than listed', () => {
      expect(hint('\\operatorname{mean}\\left(1,2,3\\right)')).toBeNull();
    });

    it('finds a call after other terms', () => {
      expect(hint('2+\\operatorname{nCr}\\left(\\right)')).toBe('n, r)');
    });
  });
});

describe('getParameterHint', () => {
  it('matches brackets, so a hint only follows the call the input ends in', () => {
    expect(getParameterHint('x\\left(\\operatorname{round}\\left(\\right)\\right)')).toBeNull();
    expect(getParameterHint('\\operatorname{round}\\left(3\\right)+1')).toBeNull();
    expect(getParameterHint('\\frac{1}{\\operatorname{round}\\left(\\right)}')).toBeNull();
  });

  it('ignores commas inside nested brackets', () => {
    expect(hint('\\operatorname{nCr}\\left(\\left(1,2\\right)\\right)')).toBe(', r)');
    expect(hint('nCr(f(1,2)')).toBe(', r)');
  });

  it('can evaluate once the required arguments are typed', () => {
    expect(getParameterHint('\\operatorname{round}\\left(3.7\\right)')).toMatchObject({ params: ['places'], canEvaluate: true });
    expect(getParameterHint('\\operatorname{mean}\\left(5\\right)')?.canEvaluate).toBe(true);
    expect(getParameterHint('\\operatorname{nCr}\\left(5\\right)')?.canEvaluate).toBe(false);
  });

  it('cannot evaluate an empty call or a bare name', () => {
    expect(getParameterHint('\\operatorname{round}\\left(\\right)')?.canEvaluate).toBe(false);
    expect(getParameterHint('\\operatorname{round}')?.canEvaluate).toBe(false);
  });
});

describe('parameterHintLatex', () => {
  it('brackets the parameters so MathQuill draws them like typed ones', () => {
    expect(parameterHintLatex(getParameterHint('nCr')!)).toBe('\\left(n,r\\right)');
    expect(parameterHintLatex(getParameterHint('nCr(')!)).toBe('\\left(n,r\\right)');
  });

  it('keeps the leading comma once an argument is typed', () => {
    expect(parameterHintLatex(getParameterHint('nCr(5')!)).toBe('\\left(,r\\right)');
  });
});

describe('functionOperatorNames', () => {
  it('lists every hinted function, space-separated, for MathQuill autoOperatorNames', () => {
    const names = functionOperatorNames.split(' ');
    expect(names).toContain('nCr');
    expect(names).toContain('stdevp');
    expect(names.every((n) => /^[a-zA-Z]+$/.test(n))).toBe(true);
  });
});
