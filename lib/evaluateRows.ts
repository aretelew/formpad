import { evaluateLatex, isIncomplete, symbolName, type Variables } from './computeEngine';
import { isUnfinishedCall } from './functionHints';
import { isKnownHard } from './hardPatterns';

/** A row of the calculator: what the user typed. */
export type Row = {
  id: number;
  latex: string;
  /**
   * Entered with ↵ at least once: its failures show as errors, not as a
   * blank result. Input that is only unfinished (`2+`) is never an error.
   */
  committed: boolean;
};

export type RowResult = {
  /** LaTeX shown after "=", or '' for none. */
  result: string;
  source: 'ce' | 'error' | 'undefined' | '';
};

const ANS_LATEX = '\\operatorname{ans}';

// `a=3` or `x_{1}=2`: a name, then a value.
const DEFINITION = /^\s*([a-zA-Z](?:_\{[a-zA-Z0-9]+\}|_[a-zA-Z0-9])?)\s*=([^=]+)$/;

type Outcome = { result: RowResult; value: number | null; defines?: string };

const blank: RowResult = { result: '', source: '' };
const failure = (row: Row): Outcome => ({
  result: row.committed ? { result: 'error', source: 'error' } : blank,
  value: null,
});

/**
 * Evaluates every row the way Desmos does:
 * - `ans` is the value of the row directly above; with no value there, the
 *   row fails.
 * - `a=3` defines a for every row, above or below it, and a definition may
 *   use another (b=a+1). Rows are evaluated again until the definitions stop
 *   changing; each round settles at least one more, so that ends.
 */
export function evaluateRows(rows: Row[], angleMode: 'RAD' | 'DEG'): RowResult[] {
  const rounds = rows.filter((row) => DEFINITION.test(row.latex)).length + 1;
  let variables: Variables = {};
  let outcomes = evaluateInOrder(rows, angleMode, variables);
  for (let round = 1; round < rounds; round++) {
    const next = definedBy(outcomes);
    if (sameVariables(next, variables)) break;
    variables = next;
    outcomes = evaluateInOrder(rows, angleMode, variables);
  }
  return outcomes.map((outcome) => outcome.result);
}

function evaluateInOrder(rows: Row[], angleMode: 'RAD' | 'DEG', variables: Variables): Outcome[] {
  const outcomes: Outcome[] = [];
  let ans: number | null = null;
  for (const row of rows) {
    const outcome = evaluateRow(row, angleMode, ans === null ? variables : { ...variables, ans });
    outcomes.push(outcome);
    ans = outcome.value;
  }
  return outcomes;
}

function evaluateRow(row: Row, angleMode: 'RAD' | 'DEG', variables: Variables): Outcome {
  const latex = row.latex.trim();
  if (!latex) return { result: blank, value: null };
  if (isUnfinishedCall(latex)) return { result: blank, value: null };
  if (isKnownHard(latex)) return failure(row);
  if (latex.includes(ANS_LATEX) && !('ans' in variables)) return failure(row);

  const match = DEFINITION.exec(latex);
  const defines = match ? symbolName(match[1]) : null;
  // A definition evaluates its right side, which can't use its own name (a=a+1).
  const [expression, scope] = match && defines ? [match[2], without(variables, defines)] : [latex, variables];
  const evaluation = evaluateLatex(expression, angleMode, scope);

  if (evaluation === null) return isIncomplete(latex) ? { result: blank, value: null } : failure(row);
  if (evaluation === 'Undefined') return { result: { result: 'undefined', source: 'undefined' }, value: null };
  return {
    // Desmos shows nothing after a row that is already its own value (42, −5).
    result: { result: evaluation.display === latex ? '' : evaluation.display, source: 'ce' },
    value: evaluation.value,
    defines: defines ?? undefined,
  };
}

function without(variables: Variables, name: string): Variables {
  const rest = { ...variables };
  delete rest[name];
  return rest;
}

function definedBy(outcomes: Outcome[]): Variables {
  const variables: Variables = {};
  for (const { defines, value } of outcomes) {
    if (defines && value !== null) variables[defines] = value;
  }
  return variables;
}

function sameVariables(a: Variables, b: Variables) {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}
