// Where the argument of a function written without parentheses ends: at the
// next function, as sin 2 ln 3 is sin(2)·ln(3), not sin(2·ln 3). The Compute
// Engine ends it there only between two trig functions.

import { LATEX_DICTIONARY, type LatexDictionaryEntry, type MathJsonExpression, type Parser } from '@cortex-js/compute-engine';

type Terminator = NonNullable<Parameters<Parser['atTerminator']>[0]>;
type ParseFunction = (parser: Parser, until?: Terminator) => MathJsonExpression | null;

/** The functions commonly written without parentheses, by their names in LaTeX. */
const FUNCTION = /^\\?(?:ln|log|lg|lb|exp|(?:arc?)?(?:sin|cos|tan|sec|csc|cot)h?)$/;

/** Whether one of them comes next: `\ln`, or `\operatorname{sech}` for one LaTeX has no command for. */
function isAtFunction(parser: Parser): boolean {
  if (parser.peek !== '\\operatorname') return FUNCTION.test(parser.peek);
  const start = parser.index;
  parser.nextToken();
  const name = parser.parseStringGroup();
  parser.index = start;
  return name !== null && FUNCTION.test(name);
}

/** Where the argument starts, from right after a function's name: past the 2 of log₂ or sin². */
function argumentStart(parser: Parser): number {
  const afterName = parser.index;
  parser.skipSpace();
  while (parser.match('_') || parser.match('^')) {
    if (parser.parseGroup() === null) parser.parseToken();
    parser.skipSpace();
  }
  const start = parser.index;
  parser.index = afterName;
  return start;
}

/** `parse`, a function's own, with its argument ending at the next function. */
const endingAtFunction = (parse: ParseFunction): ParseFunction => (parser, until) => {
  const start = argumentStart(parser);
  return parse(parser, {
    minPrec: until?.minPrec ?? 0,
    // One right at the start is the argument: ln sin 2.
    condition: (at) => (at.index > start && isAtFunction(at)) || (until?.condition?.(at) ?? false),
  });
};

/** What an entry of the dictionary may have: a trigger is `ln`, for \operatorname{ln}, or `\ln`. */
type Entry = {
  name?: string;
  serialize?: unknown;
  symbolTrigger?: string;
  latexTrigger?: string | string[];
  parse?: unknown;
};

/**
 * How to read these functions, in place of the Compute Engine's own entries.
 * Those keep the names, which must be unique, and how the functions are written.
 */
export const FUNCTION_ENTRIES = LATEX_DICTIONARY.flatMap((entry) => {
  const { name: _name, serialize: _serialize, ...reading }: Entry = entry;
  const { symbolTrigger, latexTrigger, parse } = reading;
  const trigger = [symbolTrigger ?? latexTrigger ?? ''].flat().join('');
  if (!FUNCTION.test(trigger) || typeof parse !== 'function') return [];
  return [{ ...reading, parse: endingAtFunction(parse as ParseFunction) } as LatexDictionaryEntry];
});
