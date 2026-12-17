import { describe, expect, it, vi } from 'vitest';
import {
  findSignature,
  functionOperatorNames,
  insertFunctionCall,
  operatorName,
  isUnfinishedCall,
  signaturesStartingWith,
} from './functionHints';

describe('isUnfinishedCall', () => {
  it('is false for empty or unrelated input', () => {
    expect(isUnfinishedCall('')).toBe(false);
    expect(isUnfinishedCall('   ')).toBe(false);
    expect(isUnfinishedCall('1+2')).toBe(false);
    expect(isUnfinishedCall('\\sin\\left(30\\right)')).toBe(false);
  });

  it('is true right after a function name, as typed or as MathQuill emits it', () => {
    expect(isUnfinishedCall('nCr')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{floor}')).toBe(true);
    expect(isUnfinishedCall('NCR')).toBe(true);
  });

  it('is false for a partial function name', () => {
    expect(isUnfinishedCall('nC')).toBe(false);
  });

  it('is true while the parentheses are empty, even for one-parameter functions', () => {
    expect(isUnfinishedCall('nCr(')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{nCr}\\left(\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{floor}\\left(\\right)')).toBe(true);
  });

  it('takes one list as all the values of a function that takes any number', () => {
    expect(isUnfinishedCall('\\operatorname{stdev}\\left(3\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{stdev}\\left(\\left[1,2,3\\right]\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{gcd}\\left(\\left[12,18\\right]\\right)')).toBe(false);
  });

  it('waits for both numbers in mod, gcd and lcm, and one in min and max', () => {
    expect(isUnfinishedCall('\\operatorname{gcd}\\left(\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{gcd}\\left(12\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{gcd}\\left(12,18\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{mod}\\left(7\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{max}\\left(\\right)')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{max}\\left(4\\right)')).toBe(false);
  });

  it('is true until every required argument is typed', () => {
    expect(isUnfinishedCall('\\operatorname{nCr}\\left(5\\right)')).toBe(true);
    expect(isUnfinishedCall('solve(x=1')).toBe(true);
    expect(isUnfinishedCall('\\operatorname{nCr}\\left(5,2\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{floor}\\left(2.7\\right)')).toBe(false);
  });

  it('is false once the required arguments are typed, with optional ones left', () => {
    expect(isUnfinishedCall('\\operatorname{round}\\left(3.7\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{mean}\\left(5\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{stdevp}\\left(5\\right)')).toBe(false);
    // Sample standard deviation needs two values
    expect(isUnfinishedCall('\\operatorname{stdev}\\left(5\\right)')).toBe(true);
  });

  it('is false for variadic calls with more arguments than listed', () => {
    expect(isUnfinishedCall('\\operatorname{mean}\\left(1,2,3\\right)')).toBe(false);
  });

  it('finds a call after other terms', () => {
    expect(isUnfinishedCall('2+\\operatorname{nCr}\\left(\\right)')).toBe(true);
  });

  it('matches brackets, so only the call the input ends in counts', () => {
    expect(isUnfinishedCall('x\\left(\\operatorname{round}\\left(\\right)\\right)')).toBe(false);
    expect(isUnfinishedCall('\\operatorname{round}\\left(3\\right)+1')).toBe(false);
    expect(isUnfinishedCall('\\frac{1}{\\operatorname{round}\\left(\\right)}')).toBe(false);
  });

  it('ignores commas inside nested brackets', () => {
    expect(isUnfinishedCall('\\operatorname{nCr}\\left(\\left(1,2\\right)\\right)')).toBe(true);
    expect(isUnfinishedCall('nCr(f(1,2)')).toBe(true);
  });
});

describe('findSignature', () => {
  it('finds a function by name, ignoring case', () => {
    expect(findSignature('nCr')?.params).toEqual(['n', 'r']);
    expect(findSignature('NCR')?.name).toBe('nCr');
  });

  it('returns undefined for unknown names', () => {
    expect(findSignature('sin')).toBeUndefined();
  });
});

describe('signaturesStartingWith', () => {
  it('lists functions whose names start with the prefix, ignoring case', () => {
    expect(signaturesStartingWith('st').map((s) => s.name)).toEqual(['stdev', 'stdevp']);
    expect(signaturesStartingWith('N').map((s) => s.name)).toEqual(['nCr', 'nPr']);
  });

  it('returns nothing for an unmatched prefix', () => {
    expect(signaturesStartingWith('zz')).toEqual([]);
  });
});

describe('insertFunctionCall', () => {
  it('writes the name as an operator, then types "(" so MathQuill auto-closes it', () => {
    const field = { write: vi.fn(), typedText: vi.fn() };
    insertFunctionCall(field, operatorName('nCr'));
    expect(field.write).toHaveBeenCalledWith('\\operatorname{nCr}');
    expect(field.typedText).toHaveBeenCalledWith('(');
    expect(field.write.mock.invocationCallOrder[0]).toBeLessThan(field.typedText.mock.invocationCallOrder[0]);
  });
});

describe('functionOperatorNames', () => {
  it('lists every function, space-separated, for MathQuill autoOperatorNames', () => {
    const names = functionOperatorNames.split(' ');
    expect(names).toContain('nCr');
    expect(names).toContain('stdevp');
    expect(names.every((n) => /^[a-zA-Z]+$/.test(n))).toBe(true);
  });
});
