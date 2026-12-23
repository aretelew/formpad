// The names in a row's math: which letters stand for a value given on the
// sheet, which are constants, and which mean something of the row's own.

import type { Row } from './rows';
import type { Results } from './evaluation/background';

/** The names with a value, as the Compute Engine writes them (`r`, `x_1`), and each one's definition with its value worked out (`V=502.65`). */
export type Definitions = ReadonlyMap<string, string>;

/** What the rows define, by their latest results: those stand until the next arrive, so a name keeps its value while its row is worked out again. */
export function definitionsIn(rows: Row[], results: Results['rows']): Definitions {
  const definitions = new Map<string, string>();
  for (const { id } of rows) {
    const answered = results.get(id);
    if (!answered?.result.defines) continue;
    const { latex, result: { defines, result } } = answered;
    const name = latex.slice(0, latex.indexOf('='));
    definitions.set(defines, result ? `${name}=${result}` : latex);
  }
  return definitions;
}

// π isn't here: MathQuill draws it upright already.
const CONSTANTS = ['e', 'i', 'τ'];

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

/** The LaTeX of a name a row can give a value to: a letter, or one with a subscript (`x_{1}`). For use in a RegExp. */
export const NAME = String.raw`[a-zA-Z](?:_\{[a-zA-Z0-9]+\}|_[a-zA-Z0-9])?`;

const INDEX = new RegExp(String.raw`\\(?:sum|prod)_\{(${NAME})=|\\lim_\{(${NAME})\\to`, 'g');
const DIFFERENTIAL = new RegExp(`d(${NAME})`, 'g');
// d/dx or d²/dx², but not d/2.
const DERIVATIVE = /\\frac\{d(?:\^\{[^}]*\})?\}\{d./;

// Names a row uses for itself, whatever the sheet says: the index of a sum,
// product or limit, the variable of an integral with limits, and the d of a
// differential. By the row, not by each use: in x+∫₀¹x dx, neither x is marked.
function ownNames(latex: string): string[] {
  const own = [...latex.matchAll(INDEX)].map((match) => match[1] ?? match[2]);
  if (latex.includes('\\int') || DERIVATIVE.test(latex)) own.push('d');
  if (latex.includes('\\int_')) own.push(...[...latex.matchAll(DIFFERENTIAL)].map((match) => match[1]));
  return own.map((name) => name.replace(/[{}]/g, ''));
}
