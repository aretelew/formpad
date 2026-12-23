// Words as names: speed=5. The editor knows nothing of them. A row's LaTeX has
// their letters, speed, and any function's name among those as that function:
// cost is `\cos t`, and answer `\operatorname{ans}wer`. So a word is found by
// how the row is spelled, and only once a row gives it a value: until then
// speed is s·p·e·e·d, and cost the cosine of t.

import { GREEK } from './greek';
import { AUTO_OPERATOR_NAMES } from './shortcuts';

const FUNCTIONS = new Set(AUTO_OPERATOR_NAMES.split(' '));

/** What `latex` spells, one letter or function: `\cos ` is cos. Null if it is neither. */
function spell(latex: string): string | null {
  const [, name, command, letter] = /^(?:\\operatorname\{([a-zA-Z]+)\}|\\([a-zA-Z]+)\s?|([a-zA-Z]))$/.exec(latex) ?? [];
  if (command) return FUNCTIONS.has(command) ? command : null;
  return name ?? letter ?? null;
}

// What isn't to be looked into for words comes first: names of matrices and
// fonts, and the subscript of a letter, but not of a function, ∫ or ∑.
const LETTER = String.raw`(?:\\operatorname\{[a-zA-Z]+\}|\\[a-zA-Z]+(?![a-zA-Z])\s?|[a-zA-Z])`;
const OPAQUE = String.raw`\\(?:begin|end|math[a-z]+|text)\{[^{}]*\}`;
const NAMED = String.raw`(?<!\\[a-zA-Z]*)[a-zA-Z]|\\(?:${Object.keys(GREEK).join('|')})|\\math[a-z]+\{[^{}]*\}`;
const SUBSCRIPT = String.raw`(?<=${NAMED})_\{(?:${LETTER}|\d)+\}`;
const TOKEN = new RegExp(`${OPAQUE}|${SUBSCRIPT}|${LETTER}|[^]`, 'g');

/** A subscript as the engine names it: v_{\max} is v_{max}. As it is if it isn't a word. */
function spellSubscript(latex: string): string {
  const parts = latex.slice(2, -1).match(new RegExp(`${LETTER}|\\d`, 'g'))!;
  const spelled = parts.map((part) => spell(part) ?? (/\d/.test(part) ? part : null));
  return spelled.includes(null) ? latex : `_{${spelled.join('')}}`;
}

const tokensIn = (latex: string) =>
  (latex.match(TOKEN) ?? []).map((token) => (token.startsWith('_{') ? spellSubscript(token) : token));

/** A word as one name to the engine, unlike any of its own (Length, beta). */
const asName = (word: string) => `\\mathit{${word}}`;

/** Where `words` are in a row of letters and functions, spelled; null for anything between. The longest wins: speeds, not speed·s. */
export function findWords(spelling: readonly (string | null)[], words: ReadonlySet<string>) {
  const longestWord = Math.max(0, ...[...words].map((word) => word.length));
  const found: { word: string; start: number; end: number }[] = [];
  for (let start = 0; start < spelling.length; start = Math.max(start + 1, found.at(-1)?.end ?? 0)) {
    let spelled = '';
    let longest: (typeof found)[number] | null = null;
    for (let i = start; spelling[i] && spelled.length < longestWord; i++) {
      spelled += spelling[i];
      if (words.has(spelled)) longest = { word: spelled, start, end: i + 1 };
    }
    if (longest) found.push(longest);
  }
  return found;
}

/** `latex` with each of `words` in it as one name: `2speed` as `2\mathit{speed}`. */
export function joinWords(latex: string, words: ReadonlySet<string>): string {
  const tokens = tokensIn(latex);
  for (const { word, start, end } of findWords(tokens.map(spell), words)) {
    tokens.fill('', start, end);
    tokens[start] = asName(word);
  }
  return tokens.join('');
}

// Not words but math: sin x=0.5 and xyz=5 are equations.
const EQUATION = new RegExp(`^(?:${[...FUNCTIONS].join('|')})?[xyz]+$`);

/** The word `latex` starts with, if it could be given a value. Of three letters or more, as ab is a·b. */
export function leadingWord(latex: string): string | null {
  const spelling = tokensIn(latex).map(spell);
  const end = spelling.indexOf(null);
  const word = (end < 0 ? spelling : spelling.slice(0, end)).join('');
  return word.length >= 3 && !FUNCTIONS.has(word) && !EQUATION.test(word) ? word : null;
}
