// LaTeX, as MathQuill writes it, as plain text: "\cos\left(2x^{2}\right)" →
// "cos(2x²)". For a sheet's title, which until the user names it is its first
// expression, shown as text in the interface's font.
//
// Unicode covers what's typed most: superscript and subscript digits and signs,
// Greek letters, √ ∫ ∑ π ≤ ×. What it can't show degrades to readable ASCII
// math: x^(a+b), (a+b)/(c+d), a_b. Broken LaTeX keeps what's readable.

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', '∘': '°',
};
const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ',
};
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
const wrap = (text: string) => (/^[\p{L}\p{N}.]+$/u.test(text) ? text : `(${text})`);

/** All of `text` in the given script, else null. */
function script(text: string, map: Record<string, string>): string | null {
  let out = '';
  for (const ch of text) {
    const mapped = map[ch];
    if (mapped === undefined) return null;
    out += mapped;
  }
  return out;
}

export function latexToText(latex: string): string {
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

  /** Up to the closing brace (consumed) or the end; `one`: a single item only. */
  function sequence(one = false): string {
    let out = '';
    // After a function name or big operator: a space before what it takes, if a word follows.
    let spaceBeforeWord = false;
    const append = (text: string, { attached = false } = {}) => {
      if (!text) return;
      if (spaceBeforeWord && !attached && isWordChar(text[0])) out += ' ';
      if (!attached) spaceBeforeWord = false;
      out += text;
    };
    const appendFunction = (name: string) => {
      if (isWordChar(out[out.length - 1])) out += ' ';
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
        const scripted = script(arg, ch === '^' ? SUPERSCRIPT : SUBSCRIPT);
        append(scripted ?? (arg ? `${ch}${arg.length === 1 ? arg : `(${arg})`}` : ''), { attached: true });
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
            index = latexToText(latex.slice(i + 1, close < 0 ? undefined : close));
            i = close < 0 ? latex.length : close + 1;
          }
          const radical = !index ? '√' : index === '3' ? '∛' : index === '4' ? '∜' : `${script(index, SUPERSCRIPT) ?? index}√`;
          append(radical + wrap(argument()));
        } else if (name === 'operatorname') appendFunction(argument());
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
