// The names in a row's math: which letters stand for a value given on the
// sheet, which are constants, and which mean something of the row's own.

import type { Row } from './rows';
import type { Results } from './evaluation/background';

/** The names with a value, as they are drawn (`r`, `x_1`, `θ`), and each one's definition with its value worked out (`V=502.65`). */
export type Definitions = ReadonlyMap<string, string>;

/** What the rows define, by their latest results: those stand until the next arrive, so a name keeps its value while its row is worked out again. */
export function definitionsIn(rows: Row[], results: Results['rows']): Definitions {
  const definitions = new Map<string, string>();
  for (const { id } of rows) {
    const answered = results.get(id);
    if (!answered?.result.defines) continue;
    const { latex, result: { result } } = answered;
    const name = latex.slice(0, latex.indexOf('='));
    definitions.set(drawn(name), result ? `${name}=${result}` : latex);
  }
  return definitions;
}

// To the Compute Engine; γ is Euler's, and φ (\varphi, not \phi) the golden
// ratio. π isn't here: MathQuill draws it upright already.
const CONSTANTS = ['e', 'i', 'τ', 'γ', 'φ'];

export type NameKind = 'constant' | 'defined';

/** Tells what a name is in the row `latex`, given the names `defined` on the sheet; null for a letter with no value, or one the row gives a meaning of its own. */
export function kindsIn(latex: string, defined: ReadonlySet<string>): (name: string) => NameKind | null {
  const own = ownNames(latex);
  return (name) => {
    if (own.includes(name)) return null;
    if (CONSTANTS.includes(name)) return 'constant';
    return defined.has(name) ? 'defined' : null;
  };
}

/**
 * The LaTeX of a name: a letter or a command (`\theta`), perhaps with a
 * subscript (`x_{1}`). For use in a RegExp. Which commands are names, and not
 * functions or constants, is for the Compute Engine to say (symbolName).
 */
export const NAME = String.raw`(?:[a-zA-Z]|\\[a-zA-Z]+)(?:_\{[a-zA-Z0-9]+\}|_[a-zA-Z0-9])?`;

// As MathQuill draws them: \phi and \epsilon aren't \varphi and \varepsilon.
const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', varkappa: 'ϰ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ',
  psi: 'ψ', omega: 'ω',
};

/** The LaTeX of a name as the text it is drawn as: `\theta_{1}` as `θ_1`. */
const drawn = (name: string) =>
  name.replace(/\\([a-zA-Z]+)/, (command, letter) => GREEK[letter] ?? command).replace(/[{}\s]/g, '');

const INDEX = new RegExp(String.raw`\\(?:sum|prod)_\{(${NAME})\s*=|\\lim_\{(${NAME})\s*\\to`, 'g');
const DIFFERENTIAL = new RegExp(String.raw`(?<!\\[a-zA-Z]*)d(${NAME})`, 'g'); // not the d of \cdot
// d/dx or d²/dx², but not d/2.
const DERIVATIVE = /\\frac\{d(?:\^\{[^}]*\})?\}\{d./;

// Names a row uses for itself, whatever the sheet says: the index of a sum,
// product or limit, the variable of an integral with limits, and the d of a
// differential. By the row, not by each use: in x+∫₀¹x dx, neither x is marked.
function ownNames(latex: string): string[] {
  const own = [...latex.matchAll(INDEX)].map((match) => match[1] ?? match[2]);
  if (latex.includes('\\int') || DERIVATIVE.test(latex)) own.push('d');
  if (latex.includes('\\int_')) own.push(...[...latex.matchAll(DIFFERENTIAL)].map((match) => match[1]));
  return own.map(drawn);
}
