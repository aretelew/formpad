// The slow worker's part of evaluation: the one expression at a time that was
// too slow for the quick worker.

import { evaluateLatex, type Limits } from '../computeEngine';
import type { FromSlow, Work } from './messages';

// 10 seconds in all.
const SLOW_LIMITS: Limits = { exact: 3_000, decimal: 7_000 };

export class SlowEvaluator {
  private work: Work | null = null;

  constructor(
    private readonly post: (message: FromSlow) => void,
    private readonly limits: Limits = SLOW_LIMITS
  ) {}

  /** Evaluates `work`, and posts what comes of it. */
  take(work: Work) {
    this.work = work;
    this.evaluate();
  }

  /** Evaluates again what waits for the solver, which has answered. */
  resume() {
    if (this.work) this.evaluate();
  }

  private evaluate() {
    const { key, latex, angle, variables } = this.work!;
    const answer = evaluateLatex(latex, angle, variables, this.limits);
    if (answer === 'Pending') return this.post({ type: 'waiting' });
    this.work = null;
    if (answer === 'TimedOut') this.post({ type: 'answer', key, answer: { failed: 'timed-out' } });
    else if (answer !== null && typeof answer === 'object' && 'failed' in answer && answer.failed === 'unavailable')
      this.post({ type: 'unavailable' });
    else this.post({ type: 'answer', key, answer });
  }
}
