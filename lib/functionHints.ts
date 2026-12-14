import type { FieldHandle } from '@/types/mathfield';

export type FunctionSignature = {
  name: string;
  params: string[];
  /** Takes any number of arguments; the last parameter repeats. */
  variadic?: true;
};

const FUNCTION_SIGNATURES: FunctionSignature[] = [
  { name: 'nCr', params: ['n', 'r'] },
  { name: 'nPr', params: ['n', 'r'] },
  { name: 'mean', params: ['value1', 'value2'], variadic: true },
  { name: 'stdev', params: ['value1', 'value2'], variadic: true },
  { name: 'stdevp', params: ['value1', 'value2'], variadic: true },
  { name: 'round', params: ['value', 'places'] },
  { name: 'floor', params: ['value'] },
  { name: 'ceil', params: ['value'] },
  { name: 'solve', params: ['equation', 'variable'] },
  { name: 'simplify', params: ['expression'] },
  { name: 'factor', params: ['expression'] },
  { name: 'expand', params: ['expression'] },
];

export const functionOperatorNames = FUNCTION_SIGNATURES.map((s) => s.name).join(' ');

// Insert `name(` with the cursor inside, exactly as typing it does: MathQuill
// adds a faint auto-closed ")" that becomes solid when ")" is typed.
export function insertFunctionCall(field: Pick<FieldHandle, 'write' | 'typedText'>, name: string) {
  field.write(`\\operatorname{${name}}`);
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

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// True while the input ends with a function the user hasn't finished calling:
// its name with no parenthesis yet, or an open call before its last argument
// has started. The calculator holds off evaluating until then.
export function isUnfinishedCall(latex: string): boolean {
  const compact = latex.replace(/\s+/g, '');
  if (!compact) return false;

  for (const { name, params } of FUNCTION_SIGNATURES) {
    const fn = `(?:\\\\operatorname\\{${escapeRegExp(name)}\\}|${escapeRegExp(name)})`;
    const call = compact.match(new RegExp(`${fn}(?:\\\\left)?\\((.*?)(?:\\\\right)?\\)?$`, 'i'));
    if (call) {
      const commas = (call[1].replace(/\\right$/, '').match(/,/g) ?? []).length;
      return commas < params.length - 1;
    }
    if (new RegExp(`${fn}$`, 'i').test(compact)) return true;
  }
  return false;
}
