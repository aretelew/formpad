// A function may be written without parentheses, ln 2, but not with another
// function in its argument: ln 2 ln 7 could be ln(2)·ln(7) or ln(2·ln 7). The
// Compute Engine picks one; the calculator asks for parentheses, as Desmos does.

import { LATEX_DICTIONARY, type Expression, type LatexDictionaryEntry, type MathJsonExpression, type Parser } from '@cortex-js/compute-engine';
import { errorCodes } from './engineErrors';
import { isNeedsParentheses, needsParentheses, type NeedsParentheses } from './rows';
import { AUTO_OPERATOR_NAMES, TYPED_FUNCTIONS } from './shortcuts';

type Terminator = NonNullable<Parameters<Parser['atTerminator']>[0]>;
type ParseFunction = (parser: Parser, until?: Terminator) => MathJsonExpression | null;

// ans is typed as a function is, but is a value.
const FUNCTIONS = new Set(AUTO_OPERATOR_NAMES.split(' ').filter((name) => name !== 'ans'));

/** Whether `latex` has a function in it: `\ln`, or `\operatorname{sech}` for one LaTeX has no command for. */
const hasFunction = (latex: string) =>
  [...latex.matchAll(/\\operatorname\s*\{([^{}]*)\}|\\([a-zA-Z]+)/g)].some(([, name, command]) =>
    FUNCTIONS.has(name?.replace(/\s/g, '') ?? command),
  );

/** Moves from a function's name to its argument: past the 2 of log₂ or sin². */
function skipScripts(parser: Parser): void {
  parser.skipSpace();
  while (parser.match('_') || parser.match('^')) {
    // Token by token: parsing it here too would double the work at each function in an exponent.
    let depth = 0;
    do {
      const token = parser.nextToken();
      depth += token === '<{>' ? 1 : token === '<}>' ? -1 : 0;
    } while (depth > 0 && !parser.atEnd);
    parser.skipSpace();
  }
}

/** `parse`, how the function `name` is read, but for an error where it needs parentheses. */
const askingForParentheses = (name: string, parse: ParseFunction): ParseFunction => (parser, until) => {
  const afterName = parser.index;
  skipScripts(parser);
  const start = parser.index;
  const hasParentheses = parser.match('(') || (parser.match('\\left') && parser.match('('));
  parser.index = start;
  if (!hasParentheses) {
    parser.parseArguments('implicit', until);
    if (hasFunction(parser.latex(start, parser.index))) return ['Error', { str: needsParentheses(name) }];
  }
  parser.index = afterName;
  return parse(parser, until);
};

/** What an entry of the dictionary may have: a trigger is `ln`, for \operatorname{ln}, or `\ln`. */
type Entry = { symbolTrigger?: string; latexTrigger?: string | string[]; parse?: unknown };

/**
 * How to read these functions, in place of the Compute Engine's own entries.
 * Those keep the names, which must be unique, and how the functions are written.
 */
export const FUNCTION_ENTRIES = LATEX_DICTIONARY.flatMap((entry) => {
  const { symbolTrigger, latexTrigger, parse }: Entry = entry;
  const name = [symbolTrigger ?? latexTrigger ?? ''].flat().join('').replace('\\', '');
  if (!TYPED_FUNCTIONS.includes(name) || typeof parse !== 'function') return [];
  const reading = { ...entry, name: undefined, serialize: undefined, parse: askingForParentheses(name, parse as ParseFunction) };
  return [reading as LatexDictionaryEntry];
});

/** The first function in `expr` that needs parentheses, as the reason there is no result; null if none does. */
export const missingParentheses = (expr: Expression): NeedsParentheses | null =>
  errorCodes(expr).find(isNeedsParentheses) ?? null;
