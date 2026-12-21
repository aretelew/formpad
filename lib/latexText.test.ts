import { describe, expect, it } from 'vitest';
import { latexToText } from './latexText';

describe('latexToText', () => {
  it.each([
    // What MathQuill writes for what the user typed.
    ['2x+1', '2x+1'],
    ['x-1', 'x−1'],
    ['\\cos\\left(2x^{2}\\right)', 'cos(2x²)'],
    ['x^{10}', 'x¹⁰'],
    ['x^{-1}', 'x⁻¹'],
    ['e^{x}', 'e^x'],
    ['e^{2x}', 'e^(2x)'],
    ['x^{n}', 'xⁿ'],
    ['x_{1}+x_{2}', 'x₁+x₂'],
    ['\\log_{2}8', 'log₂ 8'],
    ['a_{n}', 'aₙ'],
    ['a_{b}', 'a_b'],
    ['\\frac{1}{2}', '½'],
    ['\\frac{3}{7}', '3/7'],
    ['\\frac{a+b}{2}', '(a+b)/2'],
    ['\\frac{1}{x+1}', '1/(x+1)'],
    ['\\sqrt{2}', '√2'],
    ['\\sqrt{x+1}', '√(x+1)'],
    ['\\sqrt[3]{8}', '∛8'],
    ['\\sqrt[5]{x}', '⁵√x'],
    ['\\left|x\\right|', '|x|'],
    ['\\left[1,2\\right]', '[1,2]'],
    ['\\pi r^{2}', 'πr²'],
    ['\\alpha+\\beta', 'α+β'],
    ['2\\cdot3', '2·3'],
    ['x\\le1', 'x≤1'],
    ['\\infty', '∞'],
    ['90^{\\circ}', '90°'],
    ['\\int_{0}^{1}xdx', '∫₀¹ xdx'],
    ['\\sum_{n=1}^{10}n', '∑ₙ₌₁¹⁰ n'],
    ['\\sin x', 'sin x'],
    ['\\sin\\left(x\\right)', 'sin(x)'],
    ['\\operatorname{nCr}\\left(5,2\\right)', 'nCr(5,2)'],
    ['5\\%\\operatorname{of}20', '5% of 20'],
    ['\\lim_{x\\to0}', 'lim_(x→0)'],
    ['\\text{speed}=3', 'speed=3'],
    ['x\\ y', 'x y'],
    ['x\\quad\\quad y', 'x y'],
    ['\\sin\\ x', 'sin x'],
  ])('%s → %s', (latex, text) => {
    expect(latexToText(latex)).toBe(text);
  });

  it('never throws on broken LaTeX, and keeps what it can read', () => {
    expect(latexToText('\\frac{1')).toBe('1');
    expect(latexToText('x^')).toBe('x');
    expect(latexToText('}{')).toBe('');
  });
});
