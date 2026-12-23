// LaTeX, as MathQuill writes it, as text with scripts: "\cos\left(2x^{2}\right)"
// → cos(2x<sup>2</sup>). For a sheet's title, which until the user names it is
// its first expression, shown in the interface's font.
//
// Every superscript and subscript is a script node, drawn as <sup> or <sub>,
// so x², e^(2x) and log₂ look alike whatever the script holds. Unicode covers
// the rest: Greek letters, √ ∫ ∑ π ≤ ×. What it can't show degrades to
// readable ASCII math: (a+b)/(c+d), and a matrix to its size: [2×3]. Broken
// LaTeX keeps what's readable.

import { definitionIn } from './names';
import { joinWords } from './words';

export type TitleNode = string | { script: 'sup' | 'sub'; children: TitleNode[] };

// While converting, a script is its text between private-use marks, which
// latexToTitle takes out of its input so that they always pair up.
const SUP_OPEN = '\uE000', SUB_OPEN = '\uE001', CLOSE = '\uE002';
const MARK = '[\uE000-\uE002]';
const sup = (text: string) => (text ? SUP_OPEN + text + CLOSE : '');
const sub = (text: string) => (text ? SUB_OPEN + text + CLOSE : '');
/** What a reader sees of converted text: without its marks. */
const visible = (text: string) => text.replace(new RegExp(MARK, 'gu'), '');

const VULGAR: Record<string, string> = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗',
  '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞',
};

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', circ: '∘', degree: '°',
  partial: '∂', nabla: '∇', cdots: '⋯', ldots: '…', dots: '…', in: '∈', cup: '∪', cap: '∩',
  angle: '∠', perp: '⊥', parallel: '∥', therefore: '∴', langle: '⟨', rangle: '⟩',
  lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', vert: '|', mid: '|',
};
/** Operators that take what follows, like a function: "∫₀¹ x", "∑ n". */
const BIG_OPERATORS: Record<string, string> = { int: '∫', iint: '∬', oint: '∮', sum: '∑', prod: '∏' };
/** Commands whose argument is text, shown as it is. */
const TEXT_COMMANDS = new Set(['text', 'textrm', 'mathrm', 'mathit', 'mathbf', 'mathsf', 'mathtt']);
/** Spacing commands that stand for a space. */
const SPACES = new Set([' ', ',', ';', ':', 'quad', 'qquad']);

const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}%]/u.test(ch);
/** Wrapped in parentheses unless it's one run of letters and digits ("x", "12", "2x", "x²"). */
const wrap = (text: string) => (/^[\p{L}\p{N}.]+$/u.test(visible(text)) ? text : `(${text})`);

/** The title of a sheet whose first expression is `latex`. */
export function latexToTitle(latex: string): TitleNode[] {
  const root: TitleNode[] = [];
  const stack: TitleNode[][] = [root];
  // cost=5, not cos t=5.
  const word = definitionIn(latex)?.word;
  const spelled = word ? joinWords(latex, new Set([word])) : latex;
  for (const part of convert(visible(spelled)).split(new RegExp(`(${MARK})`, 'u'))) {
    const into = stack[stack.length - 1];
    if (part === SUP_OPEN || part === SUB_OPEN) {
      const children: TitleNode[] = [];
      into.push({ script: part === SUP_OPEN ? 'sup' : 'sub', children });
      stack.push(children);
    } else if (part === CLOSE) stack.pop();
    else if (part) into.push(part);
  }
  return root;
}

function convert(latex: string): string {
  let i = 0;

  /** A command's name after its backslash: a run of letters, or one other character. */
  function commandName(): string {
    const letters = /^[a-zA-Z]+/.exec(latex.slice(i));
    const name = letters ? letters[0] : latex[i] ?? '';
    i += name.length;
    return name;
  }

  /** `{…}`, a command, or one character: what ^, _ and \frac take. */
  function argument(): string {
    while (latex[i] === ' ') i++;
    if (i >= latex.length) return '';
    if (latex[i] === '{') { i++; return sequence(); }
    if (latex[i] === '\\') return sequence(true);
    const ch = latex[i++];
    return ch === '-' ? '−' : ch;
  }

  /** A matrix, from after its \begin through its \end, as its size: [2×3].
   *  Its entries would run on, and don't read as a matrix on one line. */
  function matrixSize(): string {
    let rows = 1, columns = 1;
    // Inside this one, a matrix in a cell has separators of its own.
    let depth = 1;
    while (i < latex.length && depth > 0) {
      const ch = latex[i++];
      const command = ch === '\\' ? commandName() : null;
      if (command === 'begin') depth++;
      else if (command === 'end') depth--;
      else if (depth > 1) continue;
      else if (command === '\\') rows++;
      else if (ch === '&' && rows === 1) columns++;
    }
    argument(); // \end's {bmatrix}
    return `[${rows}×${columns}]`;
  }

  /** Up to the closing brace (consumed) or the end; `one`: a single item only. */
  function sequence(one = false): string {
    let out = '';
    // After a function name or big operator: a space before what it takes, if a word follows.
    let spaceBeforeWord = false;
    const append = (text: string, { attached = false } = {}) => {
      if (!text) return;
      if (spaceBeforeWord && !attached && isWordChar(visible(text)[0])) out += ' ';
      if (!attached) spaceBeforeWord = false;
      out += text;
    };
    const appendFunction = (name: string) => {
      if (isWordChar(visible(out).slice(-1))) out += ' ';
      append(name);
      spaceBeforeWord = true;
    };

    while (i < latex.length) {
      const ch = latex[i];
      if (ch === '}') { i++; if (!one) return out; continue; }
      i++;
      if (ch === '{') append(sequence());
      else if (ch === ' ') { /* LaTeX ignores spaces in math */ }
      else if (ch === '^' || ch === '_') {
        const arg = argument();
        // A degree sign is already raised: 90° rather than 90 with a raised ∘.
        append(ch === '^' ? (arg === '∘' ? '°' : sup(arg)) : sub(arg), { attached: true });
      } else if (ch === '-') append('−');
      else if (ch === '\\') {
        const name = commandName();
        if (name === 'left' || name === 'right') {
          const delim = latex[i] === '\\' ? (i++, commandName()) : latex[i++] ?? '';
          append(delim === '.' ? '' : SYMBOLS[delim] ?? delim);
        } else if (name === 'frac') {
          const num = argument(), den = argument();
          append(!den ? num : VULGAR[`${num}/${den}`] ?? `${wrap(num)}/${wrap(den)}`);
        } else if (name === 'sqrt') {
          let index = '';
          if (latex[i] === '[') {
            const close = latex.indexOf(']', i);
            index = convert(latex.slice(i + 1, close < 0 ? undefined : close));
            i = close < 0 ? latex.length : close + 1;
          }
          const radical = !index ? '√' : index === '3' ? '∛' : index === '4' ? '∜' : `${sup(index)}√`;
          append(radical + wrap(argument()));
        } else if (name === 'begin') append(matrixSize());
        else if (name === 'operatorname') appendFunction(argument());
        else if (TEXT_COMMANDS.has(name)) append(argument());
        else if (SPACES.has(name)) { if (out && !out.endsWith(' ')) out += ' '; spaceBeforeWord = false; }
        else if (name in BIG_OPERATORS) appendFunction(BIG_OPERATORS[name]);
        else if (name in SYMBOLS) append(SYMBOLS[name]);
        else if (/^[a-zA-Z]+$/.test(name)) appendFunction(name); // \sin, \log, \lim, …
        else append(name); // \% \{ \} \$ …
      } else append(ch);
      if (one) return out;
    }
    return out;
  }

  // A stray closing brace ends a sequence early: carry on after it.
  let out = '';
  while (i < latex.length) out += sequence();
  return out.trim();
}
