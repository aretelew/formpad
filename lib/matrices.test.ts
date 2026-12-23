import { describe, expect, it } from 'vitest';
import { evaluateRows } from './evaluateRows';
import { matrixLatex } from './matrices';
import type { Modes } from './modes';

const DECIMAL: Modes = { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' };
const EXACT: Modes = { ...DECIMAL, numberFormat: 'EXACT' };
const COMPLEX: Modes = { ...DECIMAL, numbers: 'COMPLEX' };

/** The matrix typed as `1,2;3,4`. */
const m = (rows: string) => matrixLatex(rows.split(';').map((row) => row.split(',')));

const GIVEN = [
  `A=${m('1,2;3,4')}`,
  `B=${m('0,1;1,0')}`,
  `C=${m('2,0;0,3')}`,
  `S=${m('1,2;2,4')}`,
  `W=${m('1,2,3;4,5,6')}`,
  `v=${m('5;6')}`,
  'k=3',
];
const last = (latex: string, modes = DECIMAL, committed = true) =>
  evaluateRows(
    [...GIVEN, latex].map((row, id) => ({ id, latex: row, committed })),
    modes
  ).at(-1)!;
const result = (latex: string, modes?: Modes) => last(latex, modes).result;

describe('matrices', () => {
  it.each([
    ['A+B', '1,3;4,4'],
    ['A-B', '1,1;2,4'],
    ['-A', '-1,-2;-3,-4'],
    ['2A', '2,4;6,8'],
    ['kA', '3,6;9,12'],
    ['\\frac{A}{2}', '0.5,1;1.5,2'],
    ['Av', '17;39'],
    ['A\\cdot W', '9,12,15;19,26,33'],
    ['A^{2}', '7,10;15,22'],
    ['A^{k}', '37,54;81,118'],
    ['A^{0}', '1,0;0,1'],
    ['W^{T}', '1,4;2,5;3,6'],
    ['A^{-1}', '-2,1;1.5,-0.5'],
    ['A^{-2}', '5.5,-2.5;-3.75,1.75'],
    ['\\operatorname{rref}\\left(W\\right)', '1,0,-1;0,1,2'],
    ['\\det\\left(A\\right)A', '-2,-4;-6,-8'],
  ])('%s', (latex, expected) => {
    expect(result(latex)).toBe(m(expected));
  });

  it.each([
    ['AB', '2,1;4,3'],
    ['BA', '3,4;1,2'],
    ['B\\cdot A', '3,4;1,2'],
    ['CBA', '6,8;3,6'],
    ['BA+AB', '5,5;5,5'],
    ['BA^{-1}', '1.5,-0.5;-2,1'],
    ['A^{-1}B', '1,-2;-0.5,1.5'],
    ['A\\left(B+C\\right)', '4,7;10,15'],
    ['\\left(B+C\\right)A', '5,8;10,14'],
  ])('keeps the order of a product: %s', (latex, expected) => {
    expect(result(latex)).toBe(m(expected));
  });

  it.each([
    ['\\det\\left(A\\right)', '-2'],
    ['\\operatorname{det}\\left(BA\\right)', '2'],
    ['\\operatorname{trace}\\left(A\\right)', '5'],
  ])('%s is a number', (latex, expected) => {
    expect(result(latex)).toBe(expected);
  });

  it('works on matrices typed in place', () => {
    expect(result(`${m('1,2;3,4')}^{-1}`)).toBe(m('-2,1;1.5,-0.5'));
    expect(result(`${m('k,2;3,4')}+A`)).toBe(m('4,4;6,8'));
  });

  it('gives exact entries, and a value the rows below can use exactly', () => {
    expect(result('A^{-1}', EXACT)).toBe(m('-2,1;\\frac{3}{2},-\\frac{1}{2}'));
    const rows = [m('3,0;0,3') + '^{-1}', '3\\operatorname{ans}'].map((latex, id) => ({ id, latex, committed: true }));
    expect(evaluateRows(rows, DECIMAL).map((row) => row.result)).toEqual([m('0.3333333333,0;0,0.3333333333'), m('1,0;0,1')]);
  });

  it('shows nothing after a matrix that is only given', () => {
    expect(result(m('1,2;3,4'))).toBe('');
    expect(result(`M=${m('1,2;3,4')}`)).toBe('');
    expect(result(`M=${m('1+1,2;3,4')}`)).toBe(m('2,2;3,4'));
  });

  it('shows entries in letters as they are', () => {
    expect(result('xA')).toBe(m('x,2x;3x,4x'));
  });

  it('has complex entries only when set to complex numbers', () => {
    const latex = `${m('i,1;1,i')}^{2}`;
    expect(result(latex)).toBe('undefined');
    expect(result(latex, COMPLEX)).toBe(m('0,2i;2i,0'));
  });

  it('has 0 for an entry that is 0 but for rounding', () => {
    expect(result(m('\\ln6-\\ln2-\\ln3,1;0,1'))).toBe(m('0,1;0,1'));
    expect(result(m('\\frac{1}{\\ln6-\\ln2-\\ln3},1;0,1'))).toBe('undefined');
  });

  it('shows a matrix’s values in a formula as its own row does', () => {
    const rows = [`L=${m('\\ln5,\\frac{1}{3}')}`, 'xL'].map((latex, id) => ({ id, latex, committed: true }));
    const shown = evaluateRows(rows, DECIMAL)[1].result;
    expect(shown).toContain('1.609');
    expect(shown).not.toContain('ln');
  });

  it('is undefined with an undefined entry', () => {
    expect(result(m('1,2;3,\\frac{1}{0}'))).toBe('undefined');
  });

  it.each([
    ['A+W', 'sizes'],
    ['W\\cdot A', 'sizes'],
    ['W^{2}', 'not-square'],
    ['W^{-1}', 'not-square'],
    ['\\det\\left(W\\right)', 'not-square'],
    ['\\operatorname{trace}\\left(W\\right)', 'not-square'],
    ['S^{-1}', 'no-inverse'],
    ['S^{-1}B', 'no-inverse'],
    ['S^{-2}', 'no-inverse'],
    [`${m('0.1,0.2;0.3,0.6')}^{-1}`, 'no-inverse'],
    ['A+1', 'not-for-matrices'],
    ['\\frac{1}{A}', 'not-for-matrices'],
    ['\\frac{B}{A}', 'not-for-matrices'],
    ['A^{0.5}', 'not-for-matrices'],
    ['2^{A}', 'not-for-matrices'],
    ['\\sqrt{A}', 'not-for-matrices'],
    ['\\sin\\left(A\\right)', 'not-for-matrices'],
    ['1+\\sin\\left(A\\right)', 'not-for-matrices'],
    ['2A=B', 'not-for-matrices'],
    [m('A,2;3,4'), 'not-for-matrices'],
  ])('says why %s fails, once entered', (latex, reason) => {
    expect(last(latex)).toEqual({ result: 'error', source: 'error', reason });
    expect(last(latex, DECIMAL, false)).toEqual({ result: '', source: '' });
  });

  it('waits for every cell', () => {
    for (const rows of [',2;3,4', '1,;3,4', '1,2;,4', '1,2;3,', ' ']) {
      expect(last(m(rows))).toEqual({ result: '', source: '' });
    }
  });
});

describe('a power of a matrix', () => {
  it.each([
    ['2.0', 'not-for-matrices'],
    ['1000001', 'too-large'],
  ])('is not worked out for %s', (power, reason) => {
    expect(last(`${m('1,2;3,4')}^{${power}}`)).toMatchObject({ result: 'error', reason });
  });
});

describe('a letter the engine has a function for', () => {
  const D = `D=${m('1,2;3,4')}`;
  it.each([
    ['D^{2}', '7,10;15,22'],
    ['D^{-1}', '-2,1;1.5,-0.5'],
    ['D\\left(A+B\\right)', '9,11;19,25'],
    ['\\frac{d}{dx}\\left(x^{2}\\right)D', '2x,4x;6x,8x'],
  ])('%s', (latex, expected) => {
    const rows = [...GIVEN, D, latex].map((row, id) => ({ id, latex: row, committed: true }));
    expect(evaluateRows(rows, DECIMAL).at(-1)!.result).toBe(m(expected));
  });

  it('is still that function without a value', () => {
    expect(result('\\frac{d}{dx}x^{2}')).toBe('2x');
  });
});

describe('^T', () => {
  const rows = (...latex: string[]) =>
    evaluateRows([...GIVEN, ...latex].map((row, id) => ({ id, latex: row, committed: true })), DECIMAL).map((row) => row.result);

  it.each([
    ['2^{T}', '8'],
    ['k^{T}', '27'],
    ['\\left(k+1\\right)^{T}', '64'],
    ['2^{T}W^{T}', m('8,32;16,40;24,48')],
    ['\\left(A+B\\right)^{T}', m('1,4;3,4')],
    ['\\int_{0}^{T}xdx', '4.5'],
  ])('is a power of anything but a matrix: %s', (latex, expected) => {
    expect(rows('T=3', latex).at(-1)).toBe(expected);
  });

  it('is a power without a value for T', () => {
    expect(result('k^{T}')).toBe('3^{T}');
  });

  it('is a transpose in the rows that T is worked out from', () => {
    expect(rows('T=W^{T}').at(-1)).toBe(m('1,4;2,5;3,6'));
    expect(rows('T=\\det\\left(M\\right)', 'M=A^{T}').slice(-2)).toEqual(['-2', m('1,3;2,4')]);
  });

  it('can’t be a power of a matrix', () => {
    expect(rows('T=A', '2^{T}').at(-1)).toBe('error');
  });
});

describe('a letter before a parenthesis', () => {
  it('multiplies when it has a value', () => {
    expect(result('k\\left(2+3\\right)')).toBe('15');
  });
});
