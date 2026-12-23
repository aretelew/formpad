// The names in a row's math: which letters stand for a value given on the
// sheet, which are constants, and which mean something of the row's own.

import { scanParens } from './brackets';
import { operatorName } from './functionHints';
import { GREEK } from './greek';
import { joinWords, leadingWord } from './words';
import type { Row } from './rows';
import type { Results } from './evaluation/background';

/** The names with a value, as they are drawn (`r`, `x_1`, `θ`, `speed`), and each one's definition with its value worked out (`V=502.65`). */
export type Definitions = ReadonlyMap<string, string>;

/** What the rows define, by their latest results: those stand until the next arrive, so a name keeps its value while its row is worked out again. */
export function definitionsIn(rows: Row[], results: Results['rows']): Definitions {
  const definitions = new Map<string, string>();
  for (const { id } of rows) {
    const answered = results.get(id);
    const definition = answered?.result.defines && definitionIn(answered.latex);
    if (!definition) continue;
    const { name, value } = definition;
    definitions.set(drawn(name), `${name}=${answered.result.result || value}`);
  }
  return definitions;
}

// To the Compute Engine; γ is Euler's, and φ (\varphi, not \phi) the golden
// ratio. π isn't here: MathQuill draws it upright already.
const CONSTANTS = ['e', 'i', 'τ', 'γ', 'φ'];

/** The words among the names `defined`, without their subscripts. */
export const wordsIn = (defined: ReadonlySet<string>) =>
  new Set([...defined].map((name) => name.split('_')[0]).filter((name) => name.length > 1));

export type NameKind = 'constant' | 'defined';

/** Tells what a name is in the row `latex`, given the names `defined` on the sheet; null for a letter with no value, or one the row gives a meaning of its own. */
export function kindsIn(latex: string, defined: ReadonlySet<string>): (name: string) => NameKind | null {
  const own = ownNames(joinWords(latex, wordsIn(defined)));
  return (name) => {
    if (own.includes(name)) return null;
    if (CONSTANTS.includes(name)) return 'constant';
    return defined.has(name) ? 'defined' : null;
  };
}

// The LaTeX of a name: a letter, a command (`\theta`) or a word (lib/words.ts),
// perhaps with a subscript (`x_{1}`). Which commands are names, and not
// functions or constants, is for the Compute Engine to say (symbolName).
const NAME = String.raw`(?:[a-zA-Z]|\\mathit\{[a-zA-Z]+\}|\\[a-zA-Z]+)(?:_\{[a-zA-Z0-9]+\}|_[a-zA-Z0-9])?`;

// `a=3`, `x_{1}=2`, `\theta=30` or `speed=5`: a name, then a value.
const DEFINITION = new RegExp(String.raw`^\s*(${NAME})\s*=([^=]+)$`);

/** What a row such as `a=3` gives a value to, and the value, in LaTeX; and the word, if the name is one. */
export function definitionIn(latex: string): { name: string; value: string; word: string | null } | null {
  const word = leadingWord(latex.trimStart());
  const match = DEFINITION.exec(joinWords(latex, new Set(word ? [word] : [])));
  return match && { name: match[1], value: match[2], word };
}

/** The LaTeX of a name as the text it is drawn as: `\theta_{1}` as `θ_1`. */
const drawn = (name: string) =>
  name.replace('\\mathit', '').replace(/\\([a-zA-Z]+)/, (command, letter) => GREEK[letter] ?? command).replace(/[{}\s]/g, '');

const INDEX = new RegExp(String.raw`\\(?:sum|prod)_\{(${NAME})\s*=|\\lim_\{(${NAME})\s*\\to`, 'g');
const DIFFERENTIAL = new RegExp(String.raw`(?<!\\[a-zA-Z]*)d(?=(${NAME}))`, 'g'); // not the d of \cdot
// d/dx or d²/dx², but not d/2.
const DERIVATIVE = /\\frac\{d(?:\^\{[^}]*\})?\}\{d./;

// Names a row uses for itself, whatever the sheet says: the index of a sum,
// product or limit, the variable of a solve or of an integral with limits, and
// the d of a differential. By the row, not by each use: in x+∫₀¹x dx, neither x
// is marked.
function ownNames(latex: string): string[] {
  const own = [...latex.matchAll(INDEX)].map((match) => match[1] ?? match[2]);
  if (latex.includes('\\int') || DERIVATIVE.test(latex)) own.push('d');
  if (latex.includes('\\int_')) own.push(...[...latex.matchAll(DIFFERENTIAL)].map((match) => match[1]));
  own.push(...solvedFor(latex));
  return own.map(drawn);
}

const LAST_ARGUMENT = new RegExp(String.raw`,\s*(${NAME})\s*$`);

/** The variables of the solves in `latex`: the x of solve(x²=4, x). */
const solvedFor = (latex: string): string[] =>
  scanParens(latex).pairs
    .filter(({ open }) => latex.slice(0, open).trimEnd().endsWith(operatorName('solve')))
    .flatMap(({ contentStart, close }) => LAST_ARGUMENT.exec(latex.slice(contentStart, close))?.[1] ?? []);
