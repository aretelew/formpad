import { describe, expect, it } from 'vitest';
import { documentLatex } from './documentLatex';

const l = String.raw;
// Spaces mean nothing in LaTeX, but for the one that ends a command: \pi r.
const compact = (latex: string | null) => latex?.replace(/(\\[a-zA-Z]+) +(?=[a-zA-Z])|\s+/g, (_, command) => (command ? `${command} ` : ''));

describe('documentLatex', () => {
  it.each([
    // What marks it as math.
    [l`$\frac{1}{2}$`, l`\frac{1}{2}`],
    [l`$$\frac{1}{2}$$`, l`\frac{1}{2}`],
    [l`\(\frac{1}{2}\)`, l`\frac{1}{2}`],
    ['\\[\n\\frac{1}{2}\n\\]\n', l`\frac{1}{2}`],
    [l`\begin{equation}\label{eq:half}\frac{1}{2}\end{equation}`, l`\frac{1}{2}`],
    [l`\begin{equation*}x+1\nonumber\end{equation*}`, 'x+1'],
    // Letters for a command.
    [l`$lim_{x\to 0} x$`, l`\lim_{x\to0}x`],
    // Spacing.
    [l`\int_{0}^{1} x^2 \, dx`, l`\int_{0}^{1}x^2dx`],
    [l`\pi\,r`, l`\pi r`],
    [l`x^{2}\!+1`, 'x^{2}+1'],
    [l`x\hspace{1em}+1`, 'x+1'],
    [l`x>0, \quad y>0\qquad`, 'x>0,y>0'],
    // Sizes, layout and fonts.
    [l`{\displaystyle \sum\limits_{n=1}^{3} n}`, l`{\sum_{n=1}^{3}n}`],
    [l`\big(1+2\big)`, '(1+2)'],
    [l`\biggl(1+2\biggr)`, '(1+2)'],
    [l`\mathbf{x}\,\mathrm{d}x`, '{x}{d}x'],
    // Commands with a plainer equivalent.
    [l`\tfrac12`, l`\frac12`],
    [l`\tbinom{5}{2}`, l`\binom{5}{2}`],
    [l`\lvert -3 \rvert`, l`\left|-3\right|`],
    [l`\left\lvert -3 \right\rvert`, l`\left|-3\right|`],
    [l`\bigl\lfloor 2.5 \bigr\rfloor`, l`\operatorname{floor}\left(2.5\right)`],
    [l`\left\lceil 2.5 \right\rceil`, l`\operatorname{ceil}\left(2.5\right)`],
    // Numbers.
    ['1{,}000+1', '1000+1'],
    ['12{,}345{,}678.5', '12345678.5'],
    [l`10\,000`, '10000'],
    ['3{,}14', '3.14'],
    ['0{,}125', '0.125'],
  ])('%s → %s', (text, latex) => {
    expect(compact(documentLatex(text))).toBe(latex);
  });

  it.each([
    l`\begin{bmatrix}1&2\\ 3&4\end{bmatrix}`,
    l`\begin{bmatrix}1&2\\,&4\end{bmatrix}`,
    l`\left(1,2\right)`,
    l`\bigcup x`,
    l`\foo{3}`,
    l`\leftarrow x`,
    l`\$5`,
  ])('leaves %s as it is', (latex) => {
    expect(documentLatex(latex)).toBe(latex);
  });

  it.each([l`x=2 \quad y=3`, l`3\qquad4`, '$a$ and $b$', '$x+1'])('doesn’t run expressions, or math and text, together: %s', (text) => {
    expect(documentLatex(text)).toBeNull();
  });

  it('finds no math in styling alone', () => {
    expect(documentLatex('$$$$')).toBeNull();
    expect(documentLatex(l`\displaystyle`)).toBeNull();
  });
});
