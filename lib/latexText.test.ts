import { describe, expect, it } from 'vitest';
import { latexToTitle, type TitleNode } from './latexText';

/** A title as HTML would draw it. */
const html = (nodes: TitleNode[]): string =>
  nodes.map((n) => (typeof n === 'string' ? n : `<${n.script}>${html(n.children)}</${n.script}>`)).join('');
const title = (latex: string) => html(latexToTitle(latex));

describe('latexToTitle', () => {
  it.each([
    // What MathQuill writes for what the user typed.
    ['2x+1', '2x+1'],
    ['x-1', 'x−1'],
    ['\\cos\\left(2x^{2}\\right)', 'cos(2x<sup>2</sup>)'],
    ['x^{10}', 'x<sup>10</sup>'],
    ['\\cos t=5', 'cost=5'],
    ['\\varrho+\\phi+\\pi', 'ϱ+ϕ+π'],
    ['\\cos t+5', 'cos t+5'],
    ['A=\\begin{bmatrix}1&2&3\\\\ 4&-5&\\frac{1}{2}\\end{bmatrix}+1', 'A=[2×3]+1'],
    ['\\begin{bmatrix} & \\\\  & \\end{bmatrix}\\begin{bmatrix}5\\end{bmatrix}^{-1}', '[2×2][1×1]<sup>−1</sup>'],
    ['\\begin{bmatrix}\\begin{bmatrix}1&2&3\\end{bmatrix}\\\\ 4\\end{bmatrix}', '[2×1]'],
    ['x^{-1}', 'x<sup>−1</sup>'],
    ['e^{x}', 'e<sup>x</sup>'],
    ['e^{2x}', 'e<sup>2x</sup>'],
    ['\\cos^{2x}', 'cos<sup>2x</sup>'],
    ['\\sin^{2}x', 'sin<sup>2</sup> x'],
    ['x^{y^{2}}', 'x<sup>y<sup>2</sup></sup>'],
    ['x^{n}', 'x<sup>n</sup>'],
    ['x_{1}+x_{2}', 'x<sub>1</sub>+x<sub>2</sub>'],
    ['\\log_{2}8', 'log<sub>2</sub> 8'],
    ['a_{n}', 'a<sub>n</sub>'],
    ['a_{b}', 'a<sub>b</sub>'],
    ['\\frac{1}{2}', '½'],
    ['\\frac{3}{7}', '3/7'],
    ['\\frac{a+b}{2}', '(a+b)/2'],
    ['\\frac{1}{x+1}', '1/(x+1)'],
    ['\\sqrt{2}', '√2'],
    ['\\sqrt{x+1}', '√(x+1)'],
    ['\\sqrt[3]{8}', '∛8'],
    ['\\sqrt[5]{x}', '<sup>5</sup>√x'],
    ['\\left|x\\right|', '|x|'],
    ['\\left[1,2\\right]', '[1,2]'],
    ['\\pi r^{2}', 'πr<sup>2</sup>'],
    ['\\alpha+\\beta', 'α+β'],
    ['2\\cdot3', '2·3'],
    ['x\\le1', 'x≤1'],
    ['\\infty', '∞'],
    ['90^{\\circ}', '90°'],
    ['\\int_{0}^{1}xdx', '∫<sub>0</sub><sup>1</sup> xdx'],
    ['\\sum_{n=1}^{10}n', '∑<sub>n=1</sub><sup>10</sup> n'],
    ['\\sin x', 'sin x'],
    ['\\sin\\left(x\\right)', 'sin(x)'],
    ['\\operatorname{nCr}\\left(5,2\\right)', 'nCr(5,2)'],
    ['5\\%\\operatorname{of}20', '5% of 20'],
    ['\\lim_{x\\to0}', 'lim<sub>x→0</sub>'],
    ['\\text{speed}=3', 'speed=3'],
    ['x\\ y', 'x y'],
    ['x\\quad\\quad y', 'x y'],
    ['\\sin\\ x', 'sin x'],
    ['\\sin\\sqrt[5]{x}', 'sin <sup>5</sup>√x'],
    ['\\sqrt{x^{a+b}}', '√(x<sup>a+b</sup>)'],
  ])('%s → %s', (latex, text) => {
    expect(title(latex)).toBe(text);
  });

  it('never throws on broken LaTeX, and keeps what it can read', () => {
    expect(title('\\frac{1')).toBe('1');
    expect(title('x^{2')).toBe('x<sup>2</sup>');
    expect(title('x^')).toBe('x');
    expect(title('}{')).toBe('');
    expect(title('\\begin{bmatrix}1&2')).toBe('[1×2]');
    expect(title('x\uE002y\uE000')).toBe('xy');
  });
});
