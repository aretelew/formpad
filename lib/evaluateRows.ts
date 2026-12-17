import { evaluateLatex, symbolName, type Value, type Variables } from './computeEngine';
import type { Modes } from './modes';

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
  /** 'pending': a solve still waiting for Giac, with no result yet. */
  source: 'ce' | 'error' | 'undefined' | 'pending' | '';
};

const ANS_LATEX = '\\operatorname{ans}';

// `a=3` or `x_{1}=2`: a name, then a value.
const DEFINITION = /^\s*([a-zA-Z](?:_\{[a-zA-Z0-9]+\}|_[a-zA-Z0-9])?)\s*=([^=]+)$/;

type Outcome = { result: RowResult; value: Value | null; defines?: string };

const blank: RowResult = { result: '', source: '' };
const nothing: Outcome = { result: blank, value: null };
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
export function evaluateRows(rows: Row[], modes: Modes): RowResult[] {
  const rounds = rows.filter((row) => DEFINITION.test(row.latex)).length + 1;
  let variables: Variables = {};
  let outcomes = evaluateInOrder(rows, modes, variables);
  for (let round = 1; round < rounds; round++) {
    const next = definedBy(outcomes);
    if (sameVariables(next, variables)) break;
    variables = next;
    outcomes = evaluateInOrder(rows, modes, variables);
  }
  return outcomes.map((outcome) => outcome.result);
}

function evaluateInOrder(rows: Row[], modes: Modes, variables: Variables): Outcome[] {
  const outcomes: Outcome[] = [];
  let ans: Value | null = null;
  for (const row of rows) {
    const outcome = evaluateRow(row, modes, ans === null ? variables : { ...variables, ans });
    outcomes.push(outcome);
    ans = outcome.value;
  }
  return outcomes;
}

function evaluateRow(row: Row, modes: Modes, variables: Variables): Outcome {
  const latex = row.latex.trim();
  if (!latex) return nothing;
  if (latex.includes(ANS_LATEX) && !('ans' in variables)) return failure(row);

  const match = DEFINITION.exec(latex);
  const defines = match ? symbolName(match[1]) : null;
  // A definition evaluates its right side, which can't use its own name (a=a+1).
  const [expression, scope] = match && defines ? [match[2], without(variables, defines)] : [latex, variables];
  const evaluation = evaluateLatex(expression, modes.angle, scope);

  if (evaluation === 'Unfinished') return nothing;
  if (evaluation === 'Pending') return { result: { result: '', source: 'pending' }, value: null };
  if (evaluation === null) return failure(row);
  if (evaluation === 'Undefined') return { result: { result: 'undefined', source: 'undefined' }, value: null };
  const shown = (modes.numberFormat === 'EXACT' && evaluation.exact) || evaluation.display;
  return {
    // Desmos shows nothing after a row that is already its own value (42, −5).
    result: { result: shown === latex ? '' : shown, source: 'ce' },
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
  // Values are numbers or MathJSON: the same value is the same JSON.
  return names.length === Object.keys(b).length && names.every((name) => JSON.stringify(a[name]) === JSON.stringify(b[name]));
}
