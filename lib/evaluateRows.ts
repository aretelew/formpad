import { evaluateLatex, symbolName, type Value, type Variables } from './computeEngine';
import type { Modes } from './modes';
import type { SolveFailure } from './giac/solve';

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

/** A new, empty row. */
export function makeRow(): Row {
  return { id: Date.now() + Math.floor(Math.random() * 1e6), latex: '', committed: false };
}

export type RowResult = {
  /** LaTeX shown after "=", or '' for none. */
  result: string;
  /** 'pending': a solve still waiting for Giac, with no result yet. */
  source: 'ce' | 'error' | 'undefined' | 'pending' | '';
  /** Set on an error from a solve that found no roots: why. */
  reason?: SolveFailure;
  /**
   * Set only on a row with both an exact form and a decimal to show (5/6 and
   * 0.8333333333), which can switch between them: whether `result` is the
   * exact form.
   */
  showsExact?: boolean;
};

/** Ids of the rows switched to the form the number format doesn't pick. */
export type Switched = ReadonlySet<number>;

const NONE_SWITCHED: Switched = new Set();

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
export function evaluateRows(rows: Row[], modes: Modes, switched: Switched = NONE_SWITCHED): RowResult[] {
  const rounds = rows.filter((row) => DEFINITION.test(row.latex)).length + 1;
  let variables: Variables = {};
  let outcomes = evaluateInOrder(rows, modes, switched, variables);
  for (let round = 1; round < rounds; round++) {
    const next = definedBy(outcomes);
    if (sameVariables(next, variables)) break;
    variables = next;
    outcomes = evaluateInOrder(rows, modes, switched, variables);
  }
  return outcomes.map((outcome) => outcome.result);
}

function evaluateInOrder(rows: Row[], modes: Modes, switched: Switched, variables: Variables): Outcome[] {
  const outcomes: Outcome[] = [];
  let ans: Value | null = null;
  for (const row of rows) {
    const outcome = evaluateRow(row, modes, switched.has(row.id), ans === null ? variables : { ...variables, ans });
    outcomes.push(outcome);
    ans = outcome.value;
  }
  return outcomes;
}

/** `switched`: show the form the number format doesn't pick, if the row has two. */
function evaluateRow(row: Row, modes: Modes, switched: boolean, variables: Variables): Outcome {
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
  if ('failed' in evaluation) {
    // Numbers too large stay too large as more digits are typed: say so at
    // once. Other failures can pass while typing (x=x on the way to x=x^2-2,
    // or a dropped connection), so show only once entered, as other errors.
    const shown = row.committed || evaluation.failed === 'too-large';
    return { result: shown ? { result: 'error', source: 'error', reason: evaluation.failed } : blank, value: null };
  }
  // Desmos shows nothing after a row that is already its own value (42, −5).
  const shown = (form: string) => (form === latex ? '' : form);
  const decimal = shown(evaluation.display);
  const exact = evaluation.exact === null ? null : shown(evaluation.exact);
  // Only a row with two forms to show can switch between them.
  const switchable = Boolean(exact && decimal);
  const exactFirst = (modes.numberFormat === 'EXACT') !== (switchable && switched);
  return {
    result: {
      result: exactFirst && exact !== null ? exact : decimal,
      source: 'ce',
      ...(switchable && { showsExact: exactFirst }),
    },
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
