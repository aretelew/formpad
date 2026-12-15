// Round brackets in LaTeX, in both forms MathQuill and typing produce:
// `\left(…\right)` and plain `(…)`.

export type BracketPair = {
  /** Index of `(` or `\left(`. */
  open: number;
  /** Index just after the opening bracket. */
  contentStart: number;
  /** Index of `)` or `\right)`. */
  close: number;
  /** Index just after the closing bracket. */
  end: number;
};

/** Matched pairs in the order they close, and the brackets left open. */
export function scanParens(latex: string): { pairs: BracketPair[]; unclosed: Omit<BracketPair, 'close' | 'end'>[] } {
  const pairs: BracketPair[] = [];
  const unclosed: Omit<BracketPair, 'close' | 'end'>[] = [];
  for (let i = 0; i < latex.length; ) {
    const open = latex.startsWith('\\left(', i) ? 6 : latex[i] === '(' ? 1 : 0;
    const close = latex.startsWith('\\right)', i) ? 7 : latex[i] === ')' ? 1 : 0;
    if (open) {
      unclosed.push({ open: i, contentStart: i + open });
      i += open;
    } else if (close) {
      const opened = unclosed.pop();
      if (opened) pairs.push({ ...opened, close: i, end: i + close });
      i += close;
    } else {
      i++;
    }
  }
  return { pairs, unclosed };
}
