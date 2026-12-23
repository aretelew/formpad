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

/** Why a row has no result, where it can be told. */
export type FailureReason = SolveFailure | MatrixFailure;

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
};

/** Ids of the rows switched to the form the number format doesn't pick. */
export type Switched = ReadonlySet<number>;
