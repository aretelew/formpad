import { describe, expect, test } from 'vitest';
import { evaluateRows } from './evaluateRows';
import { DEFAULT_MODES } from './modes';
import { definitionsIn, kindsIn, wordsIn } from './names';

/** What a sheet of these rows defines. */
function definitionsOf(...latex: string[]) {
  const rows = latex.map((latex, id) => ({ id, latex, committed: true }));
  const results = evaluateRows(rows, DEFAULT_MODES);
  return definitionsIn(rows, new Map(rows.map(({ id, latex }, i) => [id, { id, latex, result: results[i] }])));
}

describe('definitionsIn', () => {
  test('gives each name its value', () => {
    expect([...definitionsOf('r=4', 'x_{12}=r+1', 'r+2')]).toEqual([
      ['r', 'r=4'],
      ['x_12', 'x_{12}=5'],
    ]);
  });

  test('keeps the last of two definitions, as the rows that use it do', () => {
    expect([...definitionsOf('r=4', 'r=5').values()]).toEqual(['r=5']);
  });

  test('gives Greek letters their value, by the letter drawn', () => {
    expect([...definitionsOf(String.raw`\theta=30`, String.raw`\lambda_{1}=\theta+1`)]).toEqual([
      ['θ', String.raw`\theta=30`],
      ['λ_1', String.raw`\lambda_{1}=31`],
    ]);
  });

  test('gives words their value, as they are spelled', () => {
    expect([...definitionsOf(String.raw`\cos t=5`, 'speed_{1}=2', String.raw`v_{\max}=9`)]).toEqual([
      ['cost', String.raw`\mathit{cost}=5`],
      ['speed_1', String.raw`\mathit{speed}_{1}=2`],
      ['v_max', 'v_{max}=9'],
    ]);
  });

  test('has only names with a value', () => {
    expect(definitionsOf('e=2', 'y=x+1', 'a=b', 'b=a', 'c=').size).toBe(0);
  });
});

describe('kindsIn', () => {
  const defined = new Set(['x', 'n', 'd', 'x_1']);
  const kinds = (latex: string, ...names: string[]) => names.map(kindsIn(latex, defined));

  test('tells constants, names with a value and other letters apart', () => {
    expect(kinds('e^{x}+x_{1}+y+i', 'e', 'x', 'x_1', 'y', 'i')).toEqual(['constant', 'defined', 'defined', null, 'constant']);
    expect(kinds('e_{1}', 'e_1')).toEqual([null]);
  });

  test('leaves alone a name the row gives a meaning of its own', () => {
    expect(kinds(String.raw`\sum_{n=1}^{5}nx`, 'n', 'x')).toEqual([null, 'defined']);
    expect(kinds(String.raw`\sum_{i=1}^{5}i`, 'i')).toEqual([null]);
    expect(kinds(String.raw`\lim_{x\to0}x`, 'x')).toEqual([null]);
    expect(kinds(String.raw`\int_{0}^{1}x_{1}dx_{1}`, 'x_1', 'd')).toEqual([null, null]);
  });

  test('tells Greek letters apart in the same way', () => {
    const greek = (latex: string, ...names: string[]) => names.map(kindsIn(latex, new Set(['θ', 'α', 'δ'])));
    expect(greek(String.raw`\theta+\beta+\gamma+\tau`, 'θ', 'β', 'γ', 'τ')).toEqual(['defined', null, 'constant', 'constant']);
    expect(greek(String.raw`\int_{0}^{1}\theta\alpha d\theta`, 'θ', 'α')).toEqual([null, 'defined']);
    expect(greek(String.raw`\sum_{\alpha=1}^{3}\alpha\theta`, 'α', 'θ')).toEqual([null, 'defined']);
    expect(greek(String.raw`\int_{0}^{1}\delta edx`, 'δ', 'e')).toEqual(['defined', 'constant']);
  });

  test('leaves the variable of an integral after a d', () => {
    const inSpeed = kindsIn(String.raw`\int_{0}^{2}speeddx`, new Set(['speed', 'x']));
    expect(['speed', 'x'].map(inSpeed)).toEqual(['defined', null]);
  });

  test('leaves the variable of a solve', () => {
    expect(kinds(String.raw`\operatorname{solve}\left(x^{2}=n,x\right)`, 'x', 'n')).toEqual([null, 'defined']);
    expect(kinds(String.raw`\operatorname{solve}\left(\max\left(n,x\right)=4,x_{1}\right)`, 'x_1', 'x')).toEqual([null, 'defined']);
    expect(kinds(String.raw`\max\left(n,x\right)`, 'x')).toEqual(['defined']);
    const inSpeed = kindsIn(String.raw`\operatorname{solve}\left(speed=x,speed\right)`, new Set(['speed', 'x']));
    expect(['speed', 'x'].map(inSpeed)).toEqual([null, 'defined']);
  });

  // These use the value: with x=3, d/dx x² is 6.
  test('marks the variable of a derivative or an integral without limits', () => {
    expect(kinds(String.raw`\frac{d}{dx}x^{2}`, 'x', 'd')).toEqual(['defined', null]);
    expect(kinds(String.raw`\int xdx`, 'x', 'd')).toEqual(['defined', null]);
  });

  test('tells the d of a differential from a variable d', () => {
    expect(kinds(String.raw`\frac{d^{2}}{dx^{2}}x`, 'd')).toEqual([null]);
    expect(kinds('dx', 'd')).toEqual(['defined']);
    expect(kinds(String.raw`\frac{d}{2}`, 'd')).toEqual(['defined']);
    expect(kinds(String.raw`\frac{d^{2}}{x}`, 'd')).toEqual(['defined']);
  });
});

test('wordsIn has the words among names', () => {
  expect([...wordsIn(new Set(['x', 'x_12', 'θ', 'speed_1', 'cost']))]).toEqual(['speed', 'cost']);
});
