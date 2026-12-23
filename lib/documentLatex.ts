// LaTeX as people copy it from papers, Overleaf or ChatGPT is written for a
// typesetter: it marks where the math starts and ends ($…$, \[…\]), and has
// spacing and sizes. MathQuill reads none of that. It takes `\,` for a comma,
// so ∫x²\,dx became the pair (∫x², dx), and drops a paste with a command it
// doesn't know. Here, what says nothing about the math goes, and commands with
// a plainer equivalent become that.

import { upgradeLatex } from './inputLatex';

/** What marks a text as math, around all of it. */
const WRAPPERS = [
  /^\$\$([^$]*)\$\$$/,
  /^\$([^$]*)\$$/,
  /^\\\[([^]*)\\\]$/,
  /^\\\(([^]*)\\\)$/,
  /^\\begin\{(?:equation|displaymath|math)\*?\}([^]*)\\end\{(?:equation|displaymath|math)\*?\}$/,
];

/** Commands that say nothing about the math, with what is in their braces. */
const ASIDES = /\\(?:label|tag|hspace|vspace)\*?\{[^{}]*\}/g;

const IGNORED = [
  // Spacing: \, \: \; \! \> and "\ ".
  ...',:;!> \n',
  ...['thinspace', 'medspace', 'thickspace', 'enspace', 'negthinspace'],
  // Sizes and layout.
  ...['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits'],
  ...['big', 'Big', 'bigg', 'Bigg'].flatMap((size) => [size, `${size}l`, `${size}r`, `${size}m`]),
  ...['nonumber', 'notag'],
  // Fonts: \mathrm{d}x is dx, \mathbf{x} is x.
  ...['mathrm', 'mathit', 'mathbf', 'mathsf', 'mathtt', 'mathnormal', 'boldsymbol'],
];

/** What to write for a command, by its name without the backslash. */
const REWRITES = new Map([
  // A space, to keep \pi\,r from becoming \pir.
  ...IGNORED.map((name) => [name, ' '] as const),
  ['qquad', '\\quad'],
  ['tfrac', '\\frac'],
  ['tbinom', '\\binom'],
  ['dbinom', '\\binom'],
  ['lvert', '\\left|'],
  ['rvert', '\\right|'],
  ['lfloor', '\\operatorname{floor}\\left('],
  ['rfloor', '\\right)'],
  ['lceil', '\\operatorname{ceil}\\left('],
  ['rceil', '\\right)'],
]);

/** The \left or \right before a delimiter whose rewrite brings its own. */
const STRETCHED = /\\(?:left|right)\s*(?=\\[lr](?:vert|floor|ceil)(?![a-zA-Z]))/g;

/** A number with {,} between its thousands, 1{,}000, but not 0{,}125. */
const THOUSANDS = /(?<![\d.}])[1-9]\d{0,2}(?:\{,\}\d{3})+(?!\d)/g;
const DECIMAL_COMMA = /(?<=\d)\{,\}(?=\d)/g;

function unwrap(latex: string): string {
  for (const wrapper of WRAPPERS) {
    const content = wrapper.exec(latex)?.[1];
    if (content !== undefined) return content;
  }
  return latex;
}

/**
 * The math in LaTeX copied from a document, for MathQuill. Commands it can't
 * read are left in. Null if there is none, text around it, or more than one
 * expression.
 */
export function documentLatex(text: string): string | null {
  const latex = upgradeLatex(unwrap(text.trim()))
    .replace(ASIDES, ' ')
    .replace(STRETCHED, '')
    // Reading a command at a time keeps \\ (a matrix's next row) whole.
    .replace(/\\([a-zA-Z]+|[^])/g, (command, name) => REWRITES.get(name) ?? command)
    .replace(THOUSANDS, (number) => number.replaceAll('{,}', ''))
    .replace(DECIMAL_COMMA, '.');
  // Math among text: $a$ and $b$.
  if (/(?<!\\)\$/.test(latex)) return null;

  // Wide space sets expressions apart, unless a comma already does.
  const parts = latex.split('\\quad').map((part) => part.trim()).filter(Boolean);
  const separate = parts.some((part, i) => i > 0 && !part.startsWith(',') && !parts[i - 1].endsWith(','));
  return parts.length === 0 || separate ? null : parts.join('');
}
