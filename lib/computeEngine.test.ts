import { beforeAll, describe, expect, it } from 'vitest';
import { evaluateLatex } from './computeEngine';
import { settled, useGiacInNode } from './giac/inNode';
import type { AngleMode, NumberSystem } from './modes';

type Evaluated = ReturnType<typeof evaluateLatex>;
const ok = (evaluation: Evaluated) =>
  evaluation === null || typeof evaluation === 'string' || 'failed' in evaluation ? null : evaluation;

// The displayed result, 'Undefined', 'Unfinished', a failed solve's reason
// ('unsolved'), or null when the CE can't read the input.
const display = (latex: string, angle: AngleMode, numbers: NumberSystem = 'REAL') => {
  const evaluation = evaluateLatex(latex, { angle, numbers });
  if (evaluation === null || typeof evaluation === 'string') return evaluation;
  return 'failed' in evaluation ? evaluation.failed : evaluation.display;
};
const rad = (latex: string) => display(latex, 'RAD');
const deg = (latex: string) => display(latex, 'DEG');
// What exact mode shows in place of the decimal; null for the decimal.
const exact = (latex: string, angle: AngleMode = 'RAD', numbers: NumberSystem = 'REAL') =>
  ok(evaluateLatex(latex, { angle, numbers }))?.exact ?? null;

describe('complex numbers', () => {
  const complex = (latex: string) => display(latex, 'RAD', 'COMPLEX');
  const complexExact = (latex: string) => exact(latex, 'RAD', 'COMPLEX');

  it.each([
    ['i', 'i'],
    ['\\sqrt{-4}', '2i'],
    ['3-i', '3-i'],
    ['\\left(1+2i\\right)\\left(3-i\\right)', '5+5i'],
    ['\\frac{1+2i}{3-i}', '0.1+0.7i'],
    ['\\sqrt{-2}', '1.414213562i'],
    ['\\ln\\left(-1\\right)', '3.141592654i'],
    ['i\\cdot10^{12}', '1\\times10^{12}i'],
    ['\\operatorname{conj}\\left(3+4i\\right)', '3-4i'],
    ['\\left[i,2\\right]', '\\left[i,\\ 2\\right]'],
  ])('%s is %s, and undefined where only real numbers are', (latex, expected) => {
    expect(complex(latex)).toBe(expected);
    expect(rad(latex)).toBe('Undefined');
  });

  it.each([
    ['i^{2}', '-1'],
    ['e^{i\\pi}', '-1'],
    ['\\left|3+4i\\right|', '5'],
    ['\\operatorname{real}\\left(3+4i\\right)', '3'],
    ['\\operatorname{imag}\\left(3+4i\\right)', '4'],
    // What rounding leaves of i is dropped.
    ['\\left(\\left(-1\\right)^{0.2}\\right)^{5}', '-1'],
  ])('%s is %s either way', (latex, expected) => {
    expect(complex(latex)).toBe(expected);
    expect(rad(latex)).toBe(expected);
  });

  it('gives arg in the angle unit', () => {
    expect(exact('\\arg\\left(1+i\\right)')).toBe('\\frac{\\pi}{4}');
    expect(deg('\\arg\\left(1+i\\right)')).toBe('45');
  });

  it('have an exact form where either part does', () => {
    expect(complexExact('\\sqrt{-8}')).toBe('2\\sqrt{2}i');
    expect(complexExact('\\frac{1+2i}{3-i}')).toBe('\\frac{1}{10}+\\frac{7}{10}i');
    expect(complexExact('\\frac{-1-\\sqrt{-3}}{2}')).toBe('-\\frac{1}{2}-\\frac{\\sqrt{3}}{2}i');
    expect(complexExact('i\\pi+2')).toBe('2+\\pi i');
    expect(complexExact('i\\left(1+\\sqrt{2}\\right)')).toBe('\\left(1+\\sqrt{2}\\right)i');
    // Whole parts are exact as decimals, and a row isn't repeated.
    for (const latex of ['\\sqrt{-4}', '5+2i+1', 'e^{i}', '\\frac{1}{2}+\\frac{1}{3}i']) expect(complexExact(latex), latex).toBeNull();
  });

  it('are undefined at infinity', () => {
    expect(complex('\\frac{i}{0}')).toBe('Undefined');
  });
});

describe('exact forms', () => {
  it('are fractions, roots and π', () => {
    expect(exact('\\frac{1}{2}+\\frac{1}{3}')).toBe('\\frac{5}{6}');
    expect(exact('\\sqrt{8}')).toBe('2\\sqrt{2}');
    expect(exact('\\sin\\left(\\frac{\\pi}{3}\\right)')).toBe('\\frac{\\sqrt{3}}{2}');
    expect(exact('\\cos\\left(45\\right)', 'DEG')).toBe('\\frac{\\sqrt{2}}{2}');
    expect(exact('\\pi+1')).toBe('1+\\pi');
    expect(exact('\\frac{\\tau}{2}')).toBe('\\pi');
    expect(exact('\\frac{1}{1000}+0')).toBe('\\frac{1}{1000}');
  });

  it('are none for integers, and what has no simple exact form', () => {
    for (const latex of ['\\frac{10}{5}', '2^{100}', '\\sin\\left(1\\right)', '\\ln\\left(2\\right)', '2^{\\pi}', '2^{-100}']) {
      expect(exact(latex), latex).toBeNull();
    }
    // A decimal typed in makes the result a decimal.
    expect(exact('0.5+\\frac{1}{3}')).toBeNull();
  });

  it('stop at integers of four digits, where a fraction stops being easier to read', () => {
    expect(exact('\\frac{1}{9999}+0')).toBe('\\frac{1}{9999}');
    expect(exact('\\frac{1}{10000}+0')).toBeNull();
    // 1/7 + 2/11 + 3/13 − 1/17 = 8451/17017: shown as its decimal.
    expect(exact('\\frac{1}{7}+\\frac{2}{11}+\\frac{3}{13}-\\frac{1}{17}')).toBeNull();
  });

  it('are none for a row already written as one: its decimal says more', () => {
    for (const latex of ['\\frac{1}{2}', '\\pi', '\\sqrt{2}', '\\pi^{2}']) expect(exact(latex), latex).toBeNull();
    expect(exact('\\frac{2}{4}')).toBe('\\frac{1}{2}');
  });
});

describe('evaluateLatex', () => {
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

    it('is 0 for nCr and nPr when r > n, as on Desmos', () => {
      expect(rad('\\operatorname{nCr}(2,5)')).toBe('0');
      expect(rad('\\operatorname{nPr}(2,5)')).toBe('0');
    });

    it('computes sample and population standard deviation', () => {
      const data = '2,4,4,4,5,5,7,9';
      expect(rad(`\\operatorname{stdev}(${data})`)).toBe('2.138089935');
      expect(rad(`\\operatorname{stdevp}(${data})`)).toBe('2');
    });

    it('waits for a second value for sample stdev', () => {
      expect(rad('\\operatorname{stdev}(3)')).toBe('Unfinished');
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
        expect(rad('\\operatorname{round}(x)')).toBe('\\operatorname{round}(x)');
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
    // Past the largest JavaScript number, 1.8×10^308, or below the smallest.
    it.each([
      ['200!', '7.88657867\\times10^{374}'],
      ['9^{999}', '1.94207917\\times10^{953}'],
      ['-9^{999}', '-1.94207917\\times10^{953}'],
      ['9^{9^{9}}', '4.28124773\\times10^{369693099}'],
      ['e^{-1000}', '5.0759589\\times10^{-435}'],
      ['\\frac{200!}{199!}', '200'],
      ['\\sin\\left(e^{1000}\\right)', '-0.9068741707'],
      ['\\operatorname{round}\\left(e^{1000}\\right)', '1.97007111\\times10^{434}'],
      ['\\operatorname{round}\\left(9^{999}\\right)-9^{999}', '0'],
      ['\\operatorname{stdev}\\left(10^{400},1\\right)', '7.07106781\\times10^{399}'],
      ['\\left[9^{999},1\\right]', '\\left[1.94207917\\times10^{953},\\ 1\\right]'],
      ['9^{999}x', '1.94207917\\times10^{953}x'],
    ])('works out %s in exponential form: %s', (latex, expected) => {
      expect(rad(latex)).toBe(expected);
    });

    it('says when a number is past the largest there is, rather than undefined', () => {
      expect(rad('10^{10^{100}}')).toBe('too-large');
      expect(rad('9^{9^{9^{9}}}')).toBe('too-large');
      expect(rad('\\tan\\left(\\frac{\\pi}{2}\\right)')).toBe('Undefined');
    });

    it('returns Undefined for division by zero and log of zero', () => {
      expect(rad('\\frac{1}{0}')).toBe('Undefined');
      expect(rad('\\ln(0)')).toBe('Undefined');
    });

    it.each(['1+', '2\\cdot', '-', 'x=', '\\frac{1}{}', '\\sqrt{}', '\\sin\\left(\\right)', '\\operatorname{nCr}'])(
      'returns Unfinished for %s, which more typing would complete',
      (latex) => {
        expect(rad(latex)).toBe('Unfinished');
      }
    );

    it.each(['2+*3', '2)', '2+\\cdot3'])('returns null for %s, which no more typing could fix', (latex) => {
      expect(rad(latex)).toBeNull();
    });
  });

  it('returns symbolic results as LaTeX', () => {
    expect(rad('x+1')).toBe('x+1');
  });

  describe('Desmos number format', () => {
    it.each([
      ['12345678901+1', '1.23456789\\times10^{10}'],
      ['2^{30}', '1.07374182\\times10^{9}'],
      ['2^{100}', '1.2676506\\times10^{30}'],
      ['-2^{100}', '-1.2676506\\times10^{30}'],
      ['10^{-10}', '1\\times10^{-10}'],
      ['10^{-20}', '1\\times10^{-20}'],
      ['0.0001', '1\\times10^{-4}'],
      ['0.00123', '0.00123'],
      ['\\frac{2}{3}\\cdot10^{8}', '66666666.67'],
      ['999999999.99', '1\\times10^{9}'],
      // Not rounded to 0, as CE 0.55 did.
      ['e^{-25}', '1.38879439\\times10^{-11}'],
    ])('%s = %s', (latex, expected) => {
      expect(rad(latex)).toBe(expected);
    });
  });

  it('has enough digits for the sine of a large number', () => {
    expect(rad('\\sin\\left(e^{100}\\right)')).toBe('0.1421981237');
  });

  it.each([
    ['1-\\tanh\\left(70\\right)', '3.16084012\\times10^{-61}'],
    ['\\ln\\left(1-\\tanh\\left(100\\right)\\right)', '-199.3068528'],
    ['\\frac{1}{1-\\tanh\\left(100\\right)}', '3.61298688\\times10^{86}'],
  ])('works out %s, which is 0 or ∞ in few digits', (latex, display) => {
    expect(rad(latex)).toBe(display);
  });

  describe('a result that is 0 but for rounding', () => {
    it.each([
      '\\ln\\left(6\\right)-\\ln\\left(2\\right)-\\ln\\left(3\\right)',
      '10^{20}\\left(\\ln\\left(6\\right)-\\ln\\left(2\\right)-\\ln\\left(3\\right)\\right)',
      '\\sin\\left(20\\right)-2\\sin\\left(10\\right)\\cos\\left(10\\right)',
      '\\sum_{n=1}^{3}\\ln\\left(n\\right)-\\ln\\left(6\\right)',
      // Rounding under a root shrinks slower.
      '\\sqrt[3]{\\ln\\left(6\\right)-\\ln\\left(2\\right)-\\ln\\left(3\\right)}',
      // With decimals typed in.
      '\\ln\\left(1.5\\right)+\\ln\\left(2\\right)-\\ln\\left(3\\right)',
      '\\sin\\left(0.5\\right)^{2}+\\cos\\left(0.5\\right)^{2}-1',
    ])('%s is 0', (latex) => {
      expect([rad(latex), deg(latex)]).toEqual(['0', '0']);
    });

    it('has no exact form either', () => {
      expect(exact('\\sqrt{5+2\\sqrt{6}}-\\sqrt{2}-\\sqrt{3}')).toBeNull();
    });

    it.each([
      ['\\frac{\\ln\\left(5\\right)}{2^{70}}', '1.36324694\\times10^{-21}'],
      ['e^{-500}', '7.12457641\\times10^{-218}'],
      ['\\cos\\left(10^{-15}\\right)-1', '-5\\times10^{-31}'],
      ['e^{\\pi\\sqrt{163}}-262537412640768744', '-7.49927403\\times10^{-13}'],
      // Too big for a JavaScript number.
      ['e^{1000}\\ln\\left(2\\right)', '1.36554924\\times10^{434}'],
    ])('but %s is not: %s', (latex, expected) => {
      expect(rad(latex)).toBe(expected);
    });

    it('has no reciprocal', () => {
      expect(rad('\\frac{1}{\\ln\\left(6\\right)-\\ln\\left(2\\right)-\\ln\\left(3\\right)}')).toBe('Undefined');
    });

    it('nor is what is too small for a JavaScript number', () => {
      expect(exact('2e^{-1000}')).toBe('\\frac{2}{e^{1000}}');
    });
  });

  describe('factorial', () => {
    it.each([
      ['3.5!', '11.6317284'],
      ['1.5!', '1.329340388'],
      ['\\left(-2.5\\right)!', '2.363271801'],
      ['\\left(1+2\\right)!', '6'],
      ['-3!', '-6'],
    ])('%s = %s', (latex, expected) => {
      expect(rad(latex)).toBe(expected);
    });

    it('is undefined at negative integers', () => {
      expect(rad('\\left(-1\\right)!')).toBe('Undefined');
      expect(rad('(-3)!')).toBe('Undefined');
    });
  });

  it('reads "a % of b" as a/100 · b', () => {
    expect(rad('20\\%\\operatorname{of}50')).toBe('10');
  });

  it('adds with total exactly, and takes lists in total and stdev', () => {
    const total = (args: string) => `\\operatorname{total}\\left(${args}\\right)`;
    expect(exact(total('\\frac{1}{2},\\frac{1}{3}'))).toBe('\\frac{5}{6}');
    expect(exact(total('\\left[\\frac{1}{2},\\frac{1}{3}\\right]'))).toBe('\\frac{5}{6}');
    expect(rad(total('\\left[1,5\\right],3'))).toBe('9');
    expect(rad('\\operatorname{stdev}\\left(\\left[1,2,3\\right]\\right)')).toBe('1');
  });

  it('reads x% as x/100, exactly', () => {
    expect(rad('50\\%')).toBe('0.5');
    expect(exact('50\\%+\\frac{1}{3}')).toBe('\\frac{5}{6}');
    expect(exact('\\frac{1}{3}\\%')).toBe('\\frac{1}{300}');
    // % binds to the number before it, not to the whole quotient.
    expect(rad('8\\div50\\%')).toBe('16');
    // A percent typed with a decimal stays a decimal.
    expect(rad('12.5\\%')).toBe('0.125');
    expect(exact('12.5\\%+\\frac{1}{3}')).toBeNull();
  });

  it.each([
    ['\\operatorname{simplify}\\left(x+x\\right)', '2x'],
    ['\\operatorname{expand}\\left(\\left(x+1\\right)^2\\right)', 'x^2+2x+1'],
    ['\\operatorname{factor}\\left(x^2-1\\right)', '(x-1)(x+1)'],
  ])('runs %s', (latex, expected) => {
    expect(rad(latex)).toBe(expected);
  });

  it('shows a list of numbers', () => {
    expect(rad('\\left[1,2,3\\right]')).toBe('\\left[1,\\ 2,\\ 3\\right]');
  });
});

// Each as the advanced keypad writes it.
describe('calculus', () => {
  it.each([
    ['\\int_{0}^{1}x^{2}dx', '0.3333333333'],
    ['\\int_{0}^{\\pi}\\sin\\left(x\\right)dx', '2'],
    ['\\int_{0}^{1}e^{x^{2}}dx', '1.462651746'],
    ['\\int_{0}^{\\infty}e^{-x}dx', '1'],
    ['\\int_{-\\infty}^{\\infty}e^{-x^{2}}dx', '1.772453851'],
    ['2\\int_{0}^{1}x\\,dx+1', '2'],
  ])('integrates %s numerically', (latex, expected) => {
    expect(rad(latex)).toBe(expected);
  });

  it('integrates in the current angle unit', () => {
    expect(deg('\\int_{0}^{180}\\sin\\left(x\\right)dx')).toBe('114.591559');
  });

  it.each([
    ['\\int_{ }^{ }x^{2}dx', '\\frac{x^3}{3}'],
    ['\\frac{d}{dx}\\left(x^{3}+2x\\right)', '3x^2+2'],
    ['\\frac{\\partial}{\\partial x}x^{2}y', '2xy'],
    ['\\frac{d^{2}}{dx^{2}}x^{3}', '6x'],
  ])('works out %s symbolically', (latex, expected) => {
    expect(rad(latex)).toBe(expected);
  });

  it.each([
    ['\\lim_{x\\to0}\\frac{\\sin\\left(x\\right)}{x}', '1'],
    ['\\lim_{x\\to\\infty}\\frac{1}{x}', '0'],
    ['\\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^{x}', '2.718281828'],
  ])('takes the limit %s', (latex, expected) => {
    expect(rad(latex)).toBe(expected);
  });

  it('takes limits in the current angle unit', () => {
    expect(deg('\\lim_{x\\to90}\\sin\\left(x\\right)')).toBe('1');
    expect(deg('\\lim_{x\\to0}\\frac{\\sin\\left(x\\right)}{x}')).toBe('0.01745329252');
  });

  it('is undefined where a limit has different sides', () => {
    expect(rad('\\lim_{x\\to0}\\frac{\\left|x\\right|}{x}')).toBe('Undefined');
  });

  it('sums and multiplies finite series', () => {
    expect(rad('\\sum_{n=1}^{10}n^{2}')).toBe('385');
    expect(rad('\\prod_{n=1}^{5}n')).toBe('120');
  });

  it.each([
    ['\\sum_{n=1}^{\\infty}\\frac{1}{n^{2}}', '1.644934067'],
    ['\\prod_{n=1}^{\\infty}\\left(1+\\frac{1}{n^{2}}\\right)', '3.67607791'],
    ['\\sum_{n=1}^{\\infty}\\frac{1}{n}', 'Undefined'],
  ])('sums the infinite series %s', (latex, expected) => {
    expect(rad(latex)).toBe(expected);
  });

  it('evaluates piecewise expressions', () => {
    expect(rad('\\begin{cases}3&3>0\\\\0&3\\le0\\end{cases}')).toBe('3');
  });

  it('works with ∞ inside an expression', () => {
    expect(rad('\\frac{1}{\\infty}')).toBe('0');
  });
});

describe('solve', () => {
  beforeAll(useGiacInNode);

  // Waits for Giac, as the calculator does, then shows the result.
  const solveLatex = (equation: string) => `\\operatorname{solve}\\left(${equation},x\\right)`;
  const solveIn = (angle: AngleMode, equation: string, numbers?: NumberSystem) =>
    settled(() => display(solveLatex(equation), angle, numbers));
  const solve = (equation: string) => solveIn('RAD', equation);
  // Exact mode's list; the decimals where it has none.
  const solveExactly = (equation: string, numbers: NumberSystem = 'REAL') =>
    settled(() => {
      const evaluation = evaluateLatex(solveLatex(equation), { angle: 'RAD', numbers });
      return evaluation === 'Pending' ? evaluation : (ok(evaluation)?.exact ?? ok(evaluation)?.display ?? null);
    });

  it('gives roots exactly in exact mode, where Giac found them exactly', async () => {
    expect(await solveExactly('x^{2}=2')).toBe('\\left[-\\sqrt{2},\\ \\sqrt{2}\\right]');
    expect(await solveExactly('\\tan\\left(x\\right)=1')).toBe('\\left[\\frac{\\pi}{4}\\right]');
    expect(await solveExactly('x^{2}-5x+6=0')).toBe('\\left[2,\\ 3\\right]');
    // Found numerically: no exact form.
    expect(await solveExactly('\\cos\\left(x\\right)=x')).toBe('\\left[0.7390851332\\right]');
  });

  it('reads Giac’s negative numbers in exact roots', async () => {
    expect(await solveExactly('x^{2}=\\frac{4}{9}')).toBe('\\left[-\\frac{2}{3},\\ \\frac{2}{3}\\right]');
    expect(await solveExactly('3x=-1')).toBe('\\left[-\\frac{1}{3}\\right]');
  });

  it('gives decimals for an equation with a decimal in it, as any row', async () => {
    expect(await solveExactly('2x=0.2')).toBe('\\left[0.1\\right]');
  });

  it('waits for Giac before it has a result', () => {
    expect(rad('\\operatorname{solve}\\left(x^{2}=49,x\\right)')).toBe('Pending');
  });

  it('lists the real roots, smallest first', async () => {
    expect(await solve('x^{2}-5x+6=0')).toBe('\\left[2,\\ 3\\right]');
    expect(await solve('2x+3=7')).toBe('\\left[2\\right]');
  });

  it('gives an empty list when no root is real', async () => {
    expect(await solve('x^{2}=-1')).toBe('\\left[\\right]');
    expect(await solve('e^{x}=-1')).toBe('\\left[\\right]');
  });

  describe('with complex numbers', () => {
    const solveComplex = (equation: string) => solveIn('RAD', equation, 'COMPLEX');

    it.each([
      ['x^{2}=-1', '-i,\\ i'],
      ['x^{3}=1', '-0.5-0.8660254038i,\\ -0.5+0.8660254038i,\\ 1'],
      ['e^{x}=-1', '3.141592654i'],
      ['\\cos\\left(x\\right)=2', '-1.316957897i,\\ 1.316957897i'],
      // Found numerically.
      [
        'x^{5}-x+1=0',
        '-1.167303978,\\ -0.1812324445-1.083954101i,\\ -0.1812324445+1.083954101i,\\ 0.7648844336-0.352471546i,\\ 0.7648844336+0.352471546i',
      ],
      // An equation with i in it.
      ['x^{2}=2i', '-1-i,\\ 1+i'],
      // Real roots are as they were, also where Giac has only those (|x|).
      ['x^{2}-5x+6=0', '2,\\ 3'],
      ['\\left|x\\right|=1', '-1,\\ 1'],
    ])('solves %s', async (equation, roots) => {
      expect(await solveComplex(equation)).toBe(`\\left[${roots}\\right]`);
    });

    it('gives roots exactly', async () => {
      expect(await solveExactly('x^{2}=-8', 'COMPLEX')).toBe('\\left[-2\\sqrt{2}i,\\ 2\\sqrt{2}i\\right]');
      expect(await solveExactly('x^{2}+x+1=0', 'COMPLEX')).toBe(
        '\\left[-\\frac{1}{2}-\\frac{\\sqrt{3}}{2}i,\\ -\\frac{1}{2}+\\frac{\\sqrt{3}}{2}i\\right]'
      );
    });

    it('solves what Giac can’t be asked', async () => {
      expect(await solveExactly('x^{2}=-2\\operatorname{sign}\\left(3\\right)', 'COMPLEX')).toBe('\\left[-\\sqrt{2}i,\\ \\sqrt{2}i\\right]');
      expect(await solveIn('RAD', 'x^{2}=-2\\operatorname{sign}\\left(3\\right)')).toBe('\\left[\\right]');
    });

    it('works in degrees', async () => {
      expect(await solveIn('DEG', '\\cos\\left(x\\right)=2', 'COMPLEX')).toBe('\\left[-75.45612929i,\\ 75.45612929i\\right]');
    });

    it('says when it can’t solve an equation', async () => {
      expect(await solveComplex('\\operatorname{floor}\\left(x\\right)=3')).toBe('unsolved');
    });
  });

  it('solves cubics, exponentials and logarithms', async () => {
    expect(await solve('x^{3}-x=0')).toBe('\\left[-1,\\ 0,\\ 1\\right]');
    expect(await solve('e^{x}=2')).toBe('\\left[0.6931471806\\right]');
    expect(await solve('\\ln\\left(x\\right)=3')).toBe('\\left[20.08553692\\right]');
    // log is base 10, which Giac calls log10: its own log is ln.
    expect(await solve('\\log\\left(x\\right)=2')).toBe('\\left[100\\right]');
    expect(await solve('\\log_{2}\\left(x\\right)=3')).toBe('\\left[8\\right]');
  });

  it('inverts a function of an expression of x', async () => {
    expect(await solveIn('DEG', '\\tan^{-1}\\left(2x\\right)=45')).toBe('\\left[0.5\\right]');
    expect(await solveIn('DEG', '\\sin^{-1}\\left(2x\\right)=30')).toBe('\\left[0.25\\right]');
    expect(await solve('\\tan^{-1}\\left(2x\\right)=0.5')).toBe('\\left[0.2731512449\\right]');
  });

  it('knows the range of an inverse function', async () => {
    expect(await solveIn('DEG', '\\tan^{-1}\\left(2x\\right)=100')).toBe('\\left[\\right]');
  });

  it('gives each root in a period, in the current angle unit', async () => {
    expect(await solveIn('DEG', '\\sin\\left(x\\right)=0.5')).toBe('\\left[30,\\ 150\\right]');
    expect(await solve('\\tan\\left(x\\right)=1')).toBe('\\left[0.7853981634\\right]');
  });

  it('finds roots with no closed form numerically', async () => {
    expect(await solve('\\cos\\left(x\\right)=x')).toBe('\\left[0.7390851332\\right]');
    expect(await solveIn('DEG', '\\cos\\left(x\\right)=x')).toBe('\\left[0.9998477415\\right]');
  });

  it('drops the noise of numeric roots', async () => {
    // Giac gives -359.999999999 and 4.86e-13 for −360 and 0.
    expect(await solveIn('DEG', '\\sin\\left(x\\right)+\\cos\\left(x\\right)=1')).toBe(
      '\\left[-360,\\ -270,\\ 0,\\ 90\\right]'
    );
  });

  it('takes real roots and decimals exactly', async () => {
    expect(await solve('\\sqrt[3]{x}=-2')).toBe('\\left[-8\\right]');
    expect(await solve('\\sqrt{x+3}=x-3')).toBe('\\left[6\\right]');
    expect(await solve('0.1x=3')).toBe('\\left[30\\right]');
    expect(await solve('\\left(x-0.000001\\right)\\left(x-1\\right)=0')).toBe('\\left[1\\times10^{-6},\\ 1\\right]');
  });

  it('knows τ as 2π', async () => {
    expect(await solve('x=\\tau')).toBe('\\left[6.283185307\\right]');
    expect(await solve('x=2\\pi')).toBe('\\left[6.283185307\\right]');
  });

  it('fails where no root is found, rather than claiming there are none', async () => {
    expect(await solve('\\operatorname{floor}\\left(x\\right)=3')).toBe('unsolved');
    // True of every x: no list of roots says that.
    expect(await solve('x=x')).toBe('unsolved');
    // Its root is 1/a, which no number says.
    expect(await solve('ax=1')).toBe('unsolved');
  });

  it('gives roots past the largest JavaScript number', async () => {
    expect(await solve('2x^{73}=902234^{4234}')).toBe('\\left[2.53740196\\times10^{345}\\right]');
    expect(await solve('x=9^{999}')).toBe('\\left[1.94207917\\times10^{953}\\right]');
  });

  it('says when the numbers are too large for Giac, and solves again after', async () => {
    // Giac writes the root out as an integer of ~30,000 digits, and crashes.
    expect(await solve('2x^{73}=9022342^{4234}')).toBe('too-large');
    expect(await solve('x^{2}=4')).toBe('\\left[-2,\\ 2\\right]');
  });
});

describe('typed functions', () => {
  const call = (name: string, args: string) => `${name}\\left(${args}\\right)`;

  it('does not treat hyperbolic functions as angles', () => {
    for (const latex of [call('\\sinh', '1'), call('\\operatorname{csch}', '1'), call('\\operatorname{arcsinh}', '1')]) {
      expect(deg(latex)).toBe(rad(latex));
    }
    expect(deg(call('\\sinh', '1'))).toBe('1.175201194');
  });

  it.each([
    [call('\\operatorname{arccot}', '1'), '45'],
    [call('\\operatorname{arccot}', '-1'), '135'],
    [call('\\operatorname{sign}', '-3'), '-1'],
    [call('\\operatorname{mod}', '-7,3'), '2'],
    [call('\\operatorname{gcd}', '12,18'), '6'],
    [call('\\operatorname{lcm}', '4,6'), '12'],
    [call('\\operatorname{min}', '4,-2,7'), '-2'],
    [call('\\operatorname{max}', '4,-2,7'), '7'],
    [call('\\operatorname{total}', '1,5,3'), '9'],
    [call('\\operatorname{var}', '1,2,3,4'), '1.666666667'],
    ['\\tau', '6.283185307'],
  ])('computes %s in degrees', (latex, expected) => {
    expect(deg(latex)).toBe(expected);
  });
});
