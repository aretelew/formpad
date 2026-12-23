import { describe, expect, it } from 'vitest';
import { evaluateRows } from './evaluateRows';
import type { Modes } from './modes';

const RAD: Modes = { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' };
const EXACT: Modes = { angle: 'RAD', numberFormat: 'EXACT', numbers: 'REAL' };

const rows = (...latex: string[]) => latex.map((l, id) => ({ id, latex: l, committed: true }));
const results = (...latex: string[]) => evaluateRows(rows(...latex), RAD).map((r) => r.result);
const exactResults = (...latex: string[]) => evaluateRows(rows(...latex), EXACT).map((r) => r.result);

describe('evaluateRows in exact mode', () => {
  it('shows exact forms, and decimals where there are none', () => {
    expect(exactResults('\\frac{1}{2}+\\frac{1}{3}', '\\sin\\left(1\\right)')).toEqual(['\\frac{5}{6}', '0.8414709848']);
  });

  it('shows the decimal of a row already exact', () => {
    expect(exactResults('\\frac{1}{2}', '\\pi')).toEqual(['0.5', '3.141592654']);
    expect(exactResults('\\sqrt{1001}', 'e^{-2}', 'e^{-1000}')).toEqual(['31.63858404', '0.1353352832', '5.0759589\\times10^{-435}']);
  });

  it('keeps ans and variables exact', () => {
    expect(exactResults('\\frac{1}{3}', '\\operatorname{ans}+\\frac{1}{6}')).toEqual(['0.3333333333', '\\frac{1}{2}']);
    expect(exactResults('a=\\sqrt{2}', 'a\\cdot a', 'a+1')).toEqual(['1.414213562', '2', '1+\\sqrt{2}']);
  });

  it('keeps ans and variables exact where their rows show decimals', () => {
    const last = (...latex: string[]) => exactResults(...latex).at(-1);
    // 8^(1/2^50) is 1.0000000000000018: too few digits to raise to the 2^50th again.
    expect(exactResults('a=\\left(8^{\\frac{1}{2^{50}}}\\right)', 'a^{2^{50}}')).toEqual(['1', '8']);
    expect(last('8^{\\frac{1}{2^{50}}}', '\\operatorname{ans}^{2^{50}}')).toBe('8');
    expect(last('a=\\ln\\left(5\\right)', 'b=\\frac{a}{2^{60}}', 'e^{2^{60}b}')).toBe('5');
    expect(last('a=\\arctan\\left(3\\right)', '\\tan\\left(a\\right)')).toBe('3');
  });

  it('keeps giant and tiny values in ans and variables', () => {
    expect(results('a=200!', 'b=199!', '\\frac{a}{b}')).toEqual(['7.88657867\\times10^{374}', '3.94328934\\times10^{372}', '200']);
    expect(results('10^{-400}', '\\operatorname{ans}\\cdot10^{401}')).toEqual(['1\\times10^{-400}', '10']);
    expect(results('a=e^{1000}', '\\ln\\left(a\\right)', 'ax')).toEqual(['1.97007111\\times10^{434}', '1000', expect.stringContaining('x')]);
  });

  it('keeps every digit of whole numbers in ans and variables', () => {
    const last = (...latex: string[]) => results(...latex).at(-1);
    expect(last('a=3^{40}', 'a-3^{40}')).toBe('0');
    expect(last('a=10^{17}+1', 'a-10^{17}')).toBe('1');
    expect(last('10^{17}+1', '\\operatorname{ans}-10^{17}')).toBe('1');
    // Past the 21 digits a decimal has.
    expect(last('a=2^{100}+1', 'a-2^{100}')).toBe('1');
    expect(last('a=200!+1', 'a-200!')).toBe('1');
    // In a formula.
    expect(last('a=2^{100}+1', 'ax-2^{100}x')).toBe('x');
  });

  it('keeps every digit of whole numbers in a matrix', () => {
    const matrix = (entry: string) => `\\begin{bmatrix}${entry}&0\\\\0&1\\end{bmatrix}`;
    const difference = '\\begin{bmatrix}1&0\\\\ 0&0\\end{bmatrix}';
    expect(results(`A=${matrix('2^{100}+1')}`, `A-${matrix('2^{100}')}`)[1]).toBe(difference);
    expect(results(matrix('10^{17}+1'), `\\operatorname{ans}-${matrix('10^{17}')}`)[1]).toBe(difference);
  });

  it('keeps the decimal of a value that is that decimal, free of rounding', () => {
    const DEG: Modes = { ...EXACT, angle: 'DEG' };
    const inverse = (value: string) => evaluateRows(rows(`a=${value}`, '\\frac{1}{a-1}'), DEG)[1].result;
    // 1, but 0.999… when worked out again.
    expect(inverse('\\tan\\left(20\\right)\\tan\\left(70\\right)')).toBe('undefined');
    // Not 1, however close.
    expect(inverse('2^{\\frac{1}{2^{100}}}')).toBe('1.82883323\\times10^{30}');
  });

  it('keeps 0 for a value that is 0 but for rounding', () => {
    const zero = '\\ln\\left(6\\right)-\\ln\\left(2\\right)-\\ln\\left(3\\right)';
    expect(exactResults(`a=${zero}`, 'a!', '\\frac{1}{a}')).toEqual(['0', '1', 'undefined']);
  });

  it('works out a variable the same however many rows it is built up in', () => {
    const row = '\\ln\\left(\\operatorname{ans}+3\\right)';
    expect(exactResults('\\ln\\left(5\\right)', ...Array(40).fill(row)).at(-1)).toBe('1.505241496');
  });

  it('shows a variable in a formula as its own row does', () => {
    expect(exactResults('a=\\ln\\left(5\\right)', 'ax')[1]).toMatch(/^1\.609.*x$/);
    expect(exactResults('a=\\sqrt{2}', 'ax')[1]).toBe('\\sqrt{2}x');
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

describe('evaluateRows with complex numbers', () => {
  const COMPLEX: Modes = { ...RAD, numbers: 'COMPLEX' };
  const complexResults = (...latex: string[]) => evaluateRows(rows(...latex), COMPLEX).map((r) => r.result);

  it('leaves them undefined unless they are on, like Desmos', () => {
    const latex = ['\\sqrt{-1}', '\\ln\\left(-1\\right)', '\\frac{1+i}{3}'];
    expect(results(...latex)).toEqual(['undefined', 'undefined', 'undefined']);
    expect(complexResults(...latex)).toEqual(['i', '3.141592654i', '0.3333333333+0.3333333333i']);
    // Real either way.
    expect(results('i^{2}')).toEqual(['-1']);
  });

  it('keeps them in ans and variables', () => {
    expect(complexResults('\\sqrt{-2}', '\\operatorname{ans}^{2}')).toEqual(['1.414213562i', '-2']);
    expect(complexResults('z=1+2i', 'z\\cdot z', '\\left|z\\right|^{2}')).toEqual(['1+2i', '-3+4i', '5']);
    expect(complexResults('z=\\ln\\left(-1\\right)', 'e^{z}')).toEqual(['3.141592654i', '-1']);
  });

  it('is an error where a function takes no complex number', () => {
    expect(complexResults('\\operatorname{floor}\\left(\\arcsin\\left(3\\right)\\right)')).toEqual(['error']);
    expect(complexResults('a=\\arcsin\\left(3\\right)', '\\operatorname{floor}\\left(a\\right)')[1]).toBe('error');
  });

  it('shows nothing after a row that is already its value', () => {
    expect(complexResults('2i', '1-3i')).toEqual(['', '']);
  });
});

describe('evaluateRows', () => {
  it('gives Greek letters a value, as other letters', () => {
    expect(results('\\theta=30', '\\alpha=\\theta+1', '2\\theta x', '\\alpha\\left(\\theta+1\\right)')).toEqual(['30', '31', '60x', '961']);
    expect(results('\\theta_{1}=2', '\\theta_{1}\\left(3\\right)', '\\theta_{1}+\\theta')).toEqual(['2', '6', '\\theta+2']);
  });

  it('gives words a value', () => {
    expect(results('speed=5', 'time=3', 'speedtime', '2speedx', 'speed_{1}=7', 'speed_{1}+speed')).toEqual(['5', '3', '15', '10x', '7', '12']);
    expect(results('\\cos t=5', '2\\cos t', '\\cos\\left(0\\right)')).toEqual(['5', '10', '1']);
    expect(results('\\operatorname{ans}wer=4', '\\operatorname{ans}wer+1', '\\operatorname{ans}+1')).toEqual(['4', '5', '6']);
  });

  it('reads a word with no value as letters', () => {
    expect(results('mgh=x', '\\frac{mgh}{m}')).toEqual(['x', 'gh']);
    expect(results('m=2', 'g=3', 'h=4', 'mgh')[3]).toBe('24');
    expect(results('\\sin x=0.5', '\\sin x')[1]).toBe('\\sin(x)');
  });

  it('gives a letter with a function for a subscript a value', () => {
    expect(results('v_{\\max}=9', 'v_{\\max}+1', '\\alpha_{\\min}=1', '\\alpha_{\\min}+1')).toEqual(['9', '10', '1', '2']);
  });

  it("doesn't let a row change a Greek constant or function", () => {
    expect(results('\\gamma=3', '\\varphi=3', '\\zeta=3', '\\Gamma=3', '\\sin=3')).toEqual(['', '', '', '', '']);
    expect(results('\\gamma=3', '\\gamma')[1]).toBe('0.5772156649');
  });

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

  it('does not let a definition use itself', () => {
    expect(results('a=a+1')).toEqual(['a+1']);
  });

  it('does not let a row change a constant', () => {
    const complex = (...latex: string[]) => evaluateRows(rows(...latex), { ...RAD, numbers: 'COMPLEX' }).map((r) => r.result);
    for (const constant of ['e', 'i', '\\pi', '\\tau']) {
      expect(complex(`${constant}+1`, `${constant}=2`)).toEqual([...complex(`${constant}+1`), '']);
    }
    // i stays one in real numbers, where it has no value.
    expect(results('i=2', 'i+1')).toEqual(['', 'undefined']);
  });

  it('leaves definitions that go in circles as letters', () => {
    expect(results('a=b', 'b=a', 'a+1', 'c=2', 'c+1')).toEqual(['b', 'a', '', '2', '3']);
    // Until one of them has a value without the others.
    expect(results('a=b\\cdot0', 'b=a+1')).toEqual(['0', '1']);
  });

  it('hides a result that is the row itself', () => {
    expect(results('42', '-5', '0.5')).toEqual(['', '', '']);
  });

  it('shows nothing for a statement, which has no value', () => {
    expect(results('2=3', '1+1=2', 'e=2', '2<3', 'y>2', 'y+1=2', '\\neg\\left(2=3\\right)')).toEqual(['', '', '', '', '', '', '']);
    // Nor once its letters have values.
    expect(results('x=3', 'x^{2}=9', 'x+y=4', 'x>5')).toEqual(['3', '', '', '']);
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
