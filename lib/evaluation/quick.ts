// The quick worker's part of evaluation: every row, on every change. It keeps
// each expression's answer, so a change evaluates only what it affects, and
// spends little on any one: what takes longer is left to the slow worker, and
// its rows are pending until that answers.

import { evaluateLatex, type Answer, type Evaluate, type Limits } from '../computeEngine';
import { evaluateRows } from '../evaluateRows';
import { RecentMap } from '../remembered';
import type { AnsweredRow, RowsRequest, Work } from './messages';

const QUICK_LIMITS: Limits = { exact: 200, decimal: 200 };

export class QuickEvaluator {
  private readonly answers = new RecentMap<Answer>(2000);
  // What is the slow worker's to answer, and whether it can be reached for it.
  private readonly tooSlow = new RecentMap<'asked' | 'unavailable'>(500);

  /** `onWork` is told the key of each expression about to be evaluated. */
  constructor(
    private readonly onWork: (key: string) => void = () => {},
    private readonly limits: Limits = QUICK_LIMITS
  ) {}

  /** The rows' results, and all they need the slow worker for. */
  evaluate({ rows, modes, switched }: RowsRequest): { rows: AnsweredRow[]; slow: Work[] } {
    const slow = new Map<string, Work>();
    const evaluate: Evaluate = (latex, { angle, numbers }, variables) => {
      const key = JSON.stringify([angle, numbers, latex, variables]);
      const known = this.answers.get(key);
      if (known !== undefined) return known;
      if (!this.tooSlow.has(key)) {
        this.onWork(key);
        const answer = evaluateLatex(latex, { angle, numbers }, variables, this.limits);
        if (answer !== 'TimedOut') {
          if (isFinal(answer)) this.answers.set(key, answer);
          return answer;
        }
        this.leaveToSlow(key);
      }
      slow.set(key, { key, latex, modes: { angle, numbers }, variables });
      return this.tooSlow.get(key) === 'unavailable' ? { failed: 'unavailable' } : 'Pending';
    };
    const results = evaluateRows(rows, modes, switched, evaluate);
    return { rows: rows.map(({ id, latex }, i) => ({ id, latex, result: results[i] })), slow: [...slow.values()] };
  }

  /** Takes the slow worker's answer. */
  answer(key: string, answer: Answer) {
    this.answers.set(key, answer);
  }

  /** Leaves an expression to the slow worker, without trying it. */
  leaveToSlow(key: string) {
    this.tooSlow.set(key, 'asked');
  }

  /** Has the rows that need the slow worker for this say it can't be reached, until it answers. */
  unavailable(key: string) {
    this.tooSlow.set(key, 'unavailable');
  }
}

// A solve waiting for Giac isn't answered yet; one that failed may be asked
// again (a dropped connection), which askGiac decides.
function isFinal(answer: Answer): boolean {
  return answer !== 'Pending' && !(answer !== null && typeof answer === 'object' && 'failed' in answer);
}
