import { evaluateLatex, symbolName, unknownsOf, type Evaluate, type Value, type Variables } from './computeEngine';
import { isMatrixResult, MATRIX_FAILURES } from './matrices';
import type { Modes } from './modes';
import { definitionIn } from './names';
import { remembered } from './remembered';
import type { FailureReason, Row, RowResult, Switched } from './rows';
import { joinWords } from './words';

const NONE_SWITCHED: Switched = new Set();

const ANS_LATEX = '\\operatorname{ans}';

// What stands for the value of a row that has none yet:
// it is still being worked out, so the rows that use it are pending too;
const PENDING = Symbol('pending');
// or it uses a definition that takes another round to settle.
const UNSETTLED = Symbol('unsettled');

type Waiting = typeof PENDING | typeof UNSETTLED;
type Scope = Record<string, Value | Waiting>;
type Outcome = { result: RowResult; value: Value | Waiting | null };

// Failures that can pass while typing: no roots (x=x on the way to x=x^2-2), a
// matrix's (A+1 on the way to A+1B), or a derivative's (d²/dx on the way to
// d²/dx²). They show only once entered, as other errors; the rest are worth
// saying at once.
const PASSING: ReadonlySet<FailureReason> = new Set<FailureReason>(['unsolved', ...MATRIX_FAILURES, 'derivative-order']);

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
 *   use another (b=a+1). Rows are evaluated in rounds, each with the
 *   definitions the last one settled, until those stop changing. A row that
 *   uses one not settled yet waits for it, rather than be worked out without.
 *
 * `evaluate` works out each expression, given the values it uses; a row it
 * answers 'Pending' for, and the rows that use its value, are pending.
 */
export function evaluateRows(
  rows: Row[],
  modes: Modes,
  switched: Switched = NONE_SWITCHED,
  evaluate: Evaluate = evaluateLatex,
): RowResult[] {
  const names = rows.flatMap((row) => definedName(row.latex) ?? []);
  let scope: Scope = Object.fromEntries(names.map((name) => [name, UNSETTLED]));
  let outcomes = evaluateInOrder(rows, modes, switched, scope, evaluate);
  // Each round settles at least one more definition; the limit is for the
  // rounds before and after those that go in circles are given up on.
  for (let round = 0; round <= 2 * names.length; round++) {
    let next = definedBy(outcomes);
    // Only definitions that go in circles (a=b, b=a) are left: they define nothing.
    if (sameScope(next, scope)) next = settledIn(next);
    if (sameScope(next, scope)) break;
    scope = next;
    outcomes = evaluateInOrder(rows, modes, switched, scope, evaluate);
  }
  return outcomes.map((outcome) => outcome.result);
}

function evaluateInOrder(rows: Row[], modes: Modes, switched: Switched, scope: Scope, evaluate: Evaluate): Outcome[] {
  // Words with no value are letters: m, g and h in mgh=x.
  const words = new Set(rows.flatMap(({ latex }) => {
    const word = definitionIn(latex)?.word;
    return word && definedName(latex)! in scope ? [word] : [];
  }));
  const outcomes: Outcome[] = [];
  let ans: Outcome['value'] = null;
  for (const row of rows) {
    const outcome = evaluateRow({ ...row, latex: joinWords(row.latex, words) }, modes, switched.has(row.id), ans === null ? scope : { ...scope, ans }, evaluate);
    outcomes.push(outcome);
    ans = outcome.value;
  }
  return outcomes;
}

/** `switched`: show the form the number format doesn't pick, if the row has two. */
function evaluateRow(row: Row, modes: Modes, switched: boolean, scope: Scope, evaluate: Evaluate): Outcome {
  const latex = row.latex.trim();
  if (!latex) return nothing;
  if (latex.includes(ANS_LATEX) && !('ans' in scope)) return failure(row);

  const defines = definedName(latex);
  const expression = defines ? latex.slice(latex.indexOf('=') + 1) : latex;
  const waiting = (value: Waiting): Outcome => ({
    result: { result: '', source: 'pending', ...(defines && { defines }) },
    value,
  });

  // The values it uses. A definition can't use its own name (a=a+1).
  const names = unknownsOf(expression).filter((name) => name in scope && name !== defines);
  if (names.some((name) => scope[name] === UNSETTLED)) return waiting(UNSETTLED);
  if (names.some((name) => scope[name] === PENDING)) return waiting(PENDING);
  const variables = Object.fromEntries(names.map((name) => [name, scope[name]])) as Variables;
  const evaluation = evaluate(expression, modes, variables);

  if (evaluation === 'Unfinished') return nothing;
  if (evaluation === 'Pending') return waiting(PENDING);
  if (evaluation === null) return failure(row);
  if (evaluation === 'Undefined') return { result: { result: 'undefined', source: 'undefined' }, value: null };
  if ('failed' in evaluation) {
    const shown = row.committed || !PASSING.has(evaluation.failed);
    return { result: shown ? { result: 'error', source: 'error', reason: evaluation.failed } : blank, value: null };
  }
  // Desmos shows nothing after a row that is already its own value (42, −5).
  // Nor after a matrix given a name, whose row has it in full already.
  const shown = (form: string) => (form === latex || (form === expression && isMatrixResult(form)) ? '' : form);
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
      ...(defines && evaluation.value !== null && { defines }),
    },
    value: evaluation.value,
  };
}

/** The CE's name for what a row such as `a=3` defines. */
const definedName = remembered((latex: string): string | null => {
  const definition = definitionIn(latex);
  return definition && symbolName(definition.name);
});

function definedBy(outcomes: Outcome[]): Scope {
  const scope: Scope = {};
  for (const { result: { defines }, value } of outcomes) {
    if (defines && value !== null) scope[defines] = value;
  }
  return scope;
}

const settledIn = (scope: Scope): Scope =>
  Object.fromEntries(Object.entries(scope).filter(([, value]) => value !== UNSETTLED));

function sameScope(a: Scope, b: Scope) {
  const names = Object.keys(a);
  // Values are numbers or MathJSON: the same value is the same JSON.
  const same = (x: Scope[string], y: Scope[string]) =>
    x === y || (typeof x !== 'symbol' && typeof y !== 'symbol' && JSON.stringify(x) === JSON.stringify(y));
  return names.length === Object.keys(b).length && names.every((name) => name in b && same(a[name], b[name]));
}
