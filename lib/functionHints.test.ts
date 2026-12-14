import { describe, expect, it } from 'vitest';
import { functionOperatorNames, getFunctionParameterHint as hint, parameterHintLatex } from './functionHints';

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

describe('parameterHintLatex', () => {
  it('brackets the parameters after a bare function name', () => {
    expect(parameterHintLatex('(n, r)')).toEqual({ latex: '\\left(n,r\\right)', continuesCall: false });
  });

  it('marks a hint that continues an opened call', () => {
    expect(parameterHintLatex('n, r)')).toEqual({ latex: '\\left(n,r\\right)', continuesCall: true });
    expect(parameterHintLatex('value)')).toEqual({ latex: '\\left(value\\right)', continuesCall: true });
  });

  it('keeps the leading comma when the first argument is typed', () => {
    expect(parameterHintLatex(', r)')).toEqual({ latex: '\\left(,r\\right)', continuesCall: true });
  });

  it('round-trips every hint getFunctionParameterHint gives', () => {
    for (const input of ['nCr', 'nCr(', 'nCr(5', 'floor(', 'stdev']) {
      const { latex } = parameterHintLatex(hint(input)!);
      expect(latex).toMatch(/^\\left\(.*\\right\)$/);
      expect(latex).not.toMatch(/\s/);
    }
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
