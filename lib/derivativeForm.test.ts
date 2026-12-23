import { describe, expect, it } from 'vitest';
import { evaluateLatex, type Variables } from './computeEngine';
import { evaluateRows } from './evaluateRows';
import { hasMisformedDerivative } from './derivativeForm';

const evaluate = (latex: string, variables?: Variables) => evaluateLatex(latex, { angle: 'RAD', numbers: 'REAL' }, variables);

describe('a derivative', () => {
  it.each([
    ['\\frac{d^{5}}{d^{5}p}\\left(p^{5}\\right)'],
    ['\\frac{d^{2}}{d^{2}x_{1}}x_{1}^{3}'],
    ['\\frac{d^{2}y}{d^{2}x}'],
    ['\\frac{\\partial^{2}}{\\partial^{2}x}x^{5}'],
    ['\\frac{\\partial}{\\partial^{2}x}x^{3}'],
    ['\\frac{d^{2}}{dx^{3}}x^{5}'],
    ['\\frac{d^{2}}{dx}x^{5}'],
    ['\\frac{d}{dx^{2}}x^{5}'],
    ['\\frac{d^{n}}{dx}x^{5}'],
    ['\\frac{\\partial^{2}}{\\partial y\\partial x^{2}}x^{2}y^{3}'],
    ['1+\\frac{\\frac{d^{2}}{dx^{3}}x^{5}}{2}'],
  ])('needs its orders where they go, and the same: %s', (latex) => {
    expect(evaluate(latex)).toEqual({ failed: 'derivative-order' });
  });

  it.each([
    ['\\frac{d^{5}}{dp^{5}}\\left(p^{5}\\right)', '120'],
    ['\\frac{d}{dp}p^{5}', '5p^4'],
    ['\\frac{d^{1}}{dx}x^{5}', '5x^4'],
    ['\\frac{d^{2}}{dx_{1}^{2}}x_{1}^{3}', '6x_1'],
    ['\\frac{dx^{2}}{dx}', '2x'],
    ['\\frac{d^{2}}{dxdy}x^{2}y^{3}', '6xy^2'],
    ['\\frac{\\partial^{3}}{\\partial y\\partial x^{2}}x^{2}y^{3}', '6y^2'],
  ])('works with them there: %s', (latex, display) => {
    expect(evaluate(latex)).toMatchObject({ display });
  });

  it.each([
    ['\\frac{d}{2}', '\\frac{d}{2}'],
    ['\\frac{d^{2}}{d^{3}x}', '\\frac{1}{dx}'],
    ['\\frac{d_{1}}{dx^{2}}', '\\frac{d_1}{dx^2}'],
    ['\\frac{d_{1}^{2}}{dx^{2}}', '\\frac{d_1^2}{dx^2}'],
  ])('is not any fraction with a d: %s', (latex, display) => {
    expect(evaluate(latex)).toMatchObject({ display });
  });

  it('is quick to tell in a long denominator', () => {
    const start = performance.now();
    expect(hasMisformedDerivative(`\\frac{d}{${'dx   '.repeat(200)}2}`)).toBe(false);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('is not one of a d with a value', () => {
    expect(evaluate('\\frac{d^{2}}{d^{2}x}', { d: 3 })).toMatchObject({ display: '\\frac{1}{x}' });
  });

  it('is an error only once entered, as typing goes through d²/dx to d²/dx²', () => {
    const result = (committed: boolean) =>
      evaluateRows([{ id: 1, latex: '\\frac{d^{2}}{dx}x^{5}', committed }], { angle: 'RAD', numbers: 'REAL', numberFormat: 'DEC' })[0];
    expect(result(false).result).toBe('');
    expect(result(true)).toEqual({ result: 'error', source: 'error', reason: 'derivative-order' });
  });
});
