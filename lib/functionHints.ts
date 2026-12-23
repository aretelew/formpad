import type { FieldHandle } from '@/types/mathfield';
import { scanParens } from './brackets';

export type FunctionSignature = {
  name: string;
  params: string[];
  /** Takes any number of arguments; the last parameter repeats. */
  variadic?: true;
  /** Arguments needed before a call can be evaluated; defaults to all params. */
  required?: number;
  /** One line on what it does, shown under the signature in signature help. */
  description: string;
};

const FUNCTION_SIGNATURES: FunctionSignature[] = [
  { name: 'nCr', params: ['n', 'r'], description: 'Ways to choose r of n items, order ignored.' },
  { name: 'nPr', params: ['n', 'r'], description: 'Ways to arrange r of n items, order counts.' },
  { name: 'mean', params: ['value1', 'value2'], variadic: true, required: 1, description: 'Arithmetic mean of the values.' },
  { name: 'stdev', params: ['value1', 'value2'], variadic: true, description: 'Sample standard deviation of the values.' },
  { name: 'stdevp', params: ['value1', 'value2'], variadic: true, required: 1, description: 'Population standard deviation of the values.' },
  { name: 'mod', params: ['value', 'divisor'], description: 'Remainder of value divided by divisor, with the divisor\'s sign.' },
  { name: 'gcd', params: ['value1', 'value2'], variadic: true, description: 'Greatest common divisor of the integers.' },
  { name: 'lcm', params: ['value1', 'value2'], variadic: true, description: 'Least common multiple of the integers.' },
  { name: 'min', params: ['value1', 'value2'], variadic: true, required: 1, description: 'Smallest of the values.' },
  { name: 'max', params: ['value1', 'value2'], variadic: true, required: 1, description: 'Largest of the values.' },
  { name: 'round', params: ['value', 'places'], required: 1, description: 'Round to a number of decimal places (default 0).' },
  { name: 'floor', params: ['value'], description: 'Round down to the nearest integer.' },
  { name: 'ceil', params: ['value'], description: 'Round up to the nearest integer.' },
  { name: 'real', params: ['number'], description: 'Real part of a complex number.' },
  { name: 'imag', params: ['number'], description: 'Imaginary part of a complex number.' },
  { name: 'conj', params: ['number'], description: 'Complex conjugate: a+bi becomes a−bi.' },
  { name: 'arg', params: ['number'], description: 'Angle of a complex number from the positive real axis.' },
  { name: 'det', params: ['matrix'], description: 'Determinant of a square matrix.' },
  { name: 'trace', params: ['matrix'], description: 'Sum of a square matrix’s diagonal.' },
  { name: 'rref', params: ['matrix'], description: 'Reduced row echelon form, as for solving a linear system.' },
  { name: 'solve', params: ['equation', 'variable'], description: 'Solve the equation for the variable.' },
  { name: 'simplify', params: ['expression'], description: 'Simplify the expression.' },
  { name: 'factor', params: ['expression'], description: 'Factor a polynomial into irreducible factors.' },
  { name: 'expand', params: ['expression'], description: 'Multiply out products and powers.' },
];

export const functionOperatorNames = FUNCTION_SIGNATURES.map((s) => s.name).join(' ');

/** `\operatorname{name}`, how MathQuill writes a function it doesn't know by a command of its own. */
export const operatorName = (name: string) => `\\operatorname{${name}}`;

// Insert a function (`\sin`, `operatorName('nCr')`) and "(" with the cursor
// inside, exactly as typing it does: MathQuill adds a faint auto-closed ")"
// that becomes solid when ")" is typed.
export function insertFunctionCall(field: Pick<FieldHandle, 'write' | 'typedText'>, command: string) {
  field.write(command);
  field.typedText('(');
}

export function findSignature(name: string): FunctionSignature | undefined {
  const lower = name.toLowerCase();
  return FUNCTION_SIGNATURES.find((s) => s.name.toLowerCase() === lower);
}

export function signaturesStartingWith(prefix: string): FunctionSignature[] {
  const lower = prefix.toLowerCase();
  return FUNCTION_SIGNATURES.filter((s) => s.name.toLowerCase().startsWith(lower));
}

// The call the input ends in: the innermost bracket still open at the end
// ("nCr(5"), or else a bracket pair that closes at the very end ("nCr\left(5\right)",
// MathQuill's form, whose closing bracket may only be a placeholder). Brackets
// are matched, so "x(round(" ends in x's call and "round(3)+1" in none.
function trailingCall(compact: string) {
  const { pairs, unclosed } = scanParens(compact);
  const innermostOpen = unclosed.at(-1);
  if (innermostOpen) {
    return { before: compact.slice(0, innermostOpen.open), args: compact.slice(innermostOpen.contentStart) };
  }
  const lastPair = pairs.at(-1);
  if (lastPair && lastPair.end === compact.length) {
    return { before: compact.slice(0, lastPair.open), args: compact.slice(lastPair.contentStart, lastPair.close) };
  }
  return null;
}

// Commas that separate this call's arguments, not ones inside nested brackets.
function countArgumentCommas(args: string) {
  let depth = 0;
  let commas = 0;
  for (let i = 0; i < args.length; ) {
    for (const [command, step] of [['\\left', 1], ['\\right', -1]] as const) {
      if (args.startsWith(command, i)) {
        depth += step;
        i += command.length;
        // Skip the delimiter after \left or \right: "(", or a command like "\{"
        i += args[i] === '\\' ? 2 : 1;
      }
    }
    const char = args[i];
    if (char === undefined) break;
    if ('({['.includes(char)) depth++;
    else if (')}]'.includes(char)) depth--;
    else if (char === ',' && depth === 0) commas++;
    i++;
  }
  return commas;
}

function endsWithName(text: string, name: string) {
  const lower = text.toLowerCase();
  const nameLower = name.toLowerCase();
  return lower.endsWith(`\\operatorname{${nameLower}}`) || lower.endsWith(nameLower);
}

// True while the input ends with a function the user hasn't finished calling:
// its name with no parenthesis yet, or an open call with fewer arguments than
// it needs (round needs only its value, nCr both n and r). The calculator
// holds off evaluating until then.
export function isUnfinishedCall(latex: string): boolean {
  const compact = latex.replace(/\s+/g, '');
  if (!compact) return false;

  const call = trailingCall(compact);
  if (call) {
    const signature = FUNCTION_SIGNATURES.find((s) => endsWithName(call.before, s.name));
    if (!signature) return false;
    // One list holds all of a variadic function's values: stdev([1,2,3]).
    if (signature.variadic && call.args.startsWith('\\left[')) return false;
    const required = signature.required ?? signature.params.length;
    const typedArgs = call.args ? countArgumentCommas(call.args) + 1 : 0;
    return typedArgs < required;
  }
  return FUNCTION_SIGNATURES.some((s) => endsWithName(compact, s.name));
}
