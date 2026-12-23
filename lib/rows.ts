// The calculator's rows and their results. Apart from evaluateRows.ts, which
// brings in the Compute Engine: the page uses these, and only the workers
// (lib/evaluation) load the engine.

import type { SolveFailure } from './giac/solve';
import type { MatrixFailure } from './matrices';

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

const NEEDS_PARENTHESES = 'needs-parentheses:';
/** The argument of a function needs parentheses (lib/functionArguments.ts), and which function's. */
export type NeedsParentheses = `${typeof NEEDS_PARENTHESES}${string}`;
export const needsParentheses = (name: string): NeedsParentheses => `${NEEDS_PARENTHESES}${name}`;
export const isNeedsParentheses = (reason: string): reason is NeedsParentheses => reason.startsWith(NEEDS_PARENTHESES);
/** The name of the function that needs them. */
export const functionIn = (reason: NeedsParentheses) => reason.slice(NEEDS_PARENTHESES.length);

/** Why a row has no result, where it can be told. 'derivative-order' is d²/d²x or d²/dx³ (lib/derivativeForm.ts). */
export type FailureReason = SolveFailure | MatrixFailure | NeedsParentheses | 'derivative-order';

export type RowResult = {
  /** LaTeX shown after "=", or '' for none. */
  result: string;
  /** 'pending': still being worked out, with no result yet. */
  source: 'ce' | 'error' | 'undefined' | 'pending' | '';
  /** Set on an error that knows why it happened. */
  reason?: FailureReason;
  /**
   * Set only on a row with both an exact form and a decimal to show (5/6 and
   * 0.8333333333), which can switch between them: whether `result` is the
   * exact form.
   */
  showsExact?: boolean;
  /** The name the row gives a value to (`a=3`), as the Compute Engine writes it: `a`, `x_1`. */
  defines?: string;
};

/** Ids of the rows switched to the form the number format doesn't pick. */
export type Switched = ReadonlySet<number>;
