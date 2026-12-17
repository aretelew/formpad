import { beforeAll, describe, expect, it } from 'vitest';
import { evaluateRows } from './evaluateRows';
import { settled, useGiacInNode } from './giac/inNode';
import type { Modes } from './modes';

const RAD: Modes = { angle: 'RAD', numberFormat: 'DEC' };
const EXACT: Modes = { angle: 'RAD', numberFormat: 'EXACT' };

const rows = (...latex: string[]) => latex.map((l, id) => ({ id, latex: l, committed: true }));
const results = (...latex: string[]) => evaluateRows(rows(...latex), RAD).map((r) => r.result);
const exactResults = (...latex: string[]) => evaluateRows(rows(...latex), EXACT).map((r) => r.result);

describe('evaluateRows in exact mode', () => {
  it('shows exact forms, and decimals where there are none', () => {
    expect(exactResults('\\frac{1}{2}+\\frac{1}{3}', '\\sin\\left(1\\right)')).toEqual(['\\frac{5}{6}', '0.8414709848']);
  });

  it('shows the decimal of a row already exact', () => {
    expect(exactResults('\\frac{1}{2}', '\\pi')).toEqual(['0.5', '3.141592654']);
  });

  it('keeps ans and variables exact', () => {
    expect(exactResults('\\frac{1}{3}', '\\operatorname{ans}+\\frac{1}{6}')).toEqual(['0.3333333333', '\\frac{1}{2}']);
    expect(exactResults('a=\\sqrt{2}', 'a\\cdot a', 'a+1')).toEqual(['1.414213562', '2', '1+\\sqrt{2}']);
  });
  it('says which form a row with two shows, and switches only those rows', () => {
    const shows = (modes: Modes, switched: number[], ...latex: string[]) =>
      evaluateRows(rows(...latex), modes, new Set(switched)).map((r) => [r.result, r.showsExact]);
    const latex = ['\\frac{1}{2}+\\frac{1}{3}', '\\sin\\left(1\\right)', '\\frac{1}{2}'];
    expect(shows(EXACT, [], ...latex)).toEqual([['\\frac{5}{6}', true], ['0.8414709848', undefined], ['0.5', undefined]]);
    expect(shows(RAD, [], ...latex)).toEqual([['0.8333333333', false], ['0.8414709848', undefined], ['0.5', undefined]]);
    // A switch flips its row, and does nothing to a row with only one form.
    expect(shows(EXACT, [0, 1, 2], ...latex)).toEqual([['0.8333333333', false], ['0.8414709848', undefined], ['0.5', undefined]]);
    expect(shows(RAD, [0, 2], ...latex)).toEqual([['\\frac{5}{6}', true], ['0.8414709848', undefined], ['0.5', undefined]]);
  });
});

describe('evaluateRows', () => {
  it('reads ans as the row directly above', () => {
    expect(results('2', '\\operatorname{ans}+1', '\\operatorname{ans}\\cdot10')).toEqual(['', '3', '30']);
  });

  it('recomputes rows using ans when a row above changes', () => {
    expect(results('27', '\\operatorname{ans}+1')).toEqual(['', '28']);
  });

  it('keeps full precision in ans', () => {
    expect(results('\\frac{1}{3}', '\\operatorname{ans}\\cdot3')).toEqual(['0.3333333333', '1']);
    expect(results('10^{-10}', '\\operatorname{ans}\\cdot2')).toEqual(['1\\times10^{-10}', '2\\times10^{-10}']);
  });

  it('marks a solve still waiting for Giac as pending, not as an error', () => {
    // No Giac here: the solve waits.
    const [solve] = evaluateRows(rows('\\operatorname{solve}\\left(x^{2}=4,x\\right)'), RAD);
    expect(solve).toEqual({ result: '', source: 'pending' });
    // Inside a larger expression too: the CE carries the pending error out.
    const [inSum] = evaluateRows(rows('\\sqrt{\\operatorname{solve}\\left(x=4,x\\right)}+1'), RAD);
    expect(inSum.source).toBe('pending');
  });

  it('is an error when the row above has no value, or there is none', () => {
    expect(results('\\operatorname{ans}+1')).toEqual(['error']);
    expect(results('1+', '\\operatorname{ans}+1')).toEqual(['', 'error']);
  });

  it('defines variables for every row', () => {
    expect(results('a+1', 'a=3', 'a\\cdot2')).toEqual(['4', '3', '6']);
    expect(results('x_{1}=2', 'x_{1}+1')).toEqual(['2', '3']);
  });

  it('resolves definitions that use each other, in any order', () => {
    expect(results('b+1', 'b=a+1', 'a=3')).toEqual(['5', '4', '3']);
    expect(results('c', 'c=b\\cdot2', 'b=a+1', 'a=1')).toEqual(['4', '4', '2', '1']);
  });

  it('does not let a definition use itself, or define a constant', () => {
    expect(results('a=a+1')).toEqual(['a+1']);
    expect(results('e=3', 'e')[1]).toBe('2.718281828');
  });

  it('hides a result that is the row itself', () => {
    expect(results('42', '-5', '0.5')).toEqual(['', '', '']);
  });

  it('shows no error while a row is still being typed', () => {
    expect(evaluateRows([{ id: 0, latex: '1+', committed: false }], RAD)).toEqual([{ result: '', source: '' }]);
  });

  it('shows no error for an unfinished row, even one entered before', () => {
    expect(results('2+', '2\\cdot', '-', 'a=', '\\frac{1}{}', '\\sqrt{}', '\\sin\\left(\\right)', 'nCr')).toEqual(
      ['', '', '', '', '', '', '', '']
    );
  });

  it('is an error when no more typing could make the row valid', () => {
    expect(results('2+*3', '2)', '2+\\cdot3')).toEqual(['error', 'error', 'error']);
  });
});

// Last: Giac stays loaded for the rest of the file, and the tests above
// need a solve that waits.
describe('evaluateRows with Giac', () => {
  beforeAll(useGiacInNode);

  it('says why a solve failed, even before the row is entered', async () => {
    const typed = [{ id: 0, latex: '\\operatorname{solve}\\left(\\operatorname{floor}\\left(x\\right)=3,x\\right)', committed: false }];
    const row = await settled(() => {
      const [result] = evaluateRows(typed, RAD);
      return result.source === 'pending' ? 'Pending' : result;
    });
    expect(row).toEqual({ result: 'error', source: 'error', reason: 'No solution found.' });
  });
});
