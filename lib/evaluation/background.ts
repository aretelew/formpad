// Evaluates the rows in the background, so the page stays usable whatever
// they hold. Two Web Workers share it:
// - the quick one evaluates every row on every change, and gives up on any
//   expression that takes more than a moment (quick.ts);
// - the slow one, started only when needed, works on those one at a time
//   (slow.ts). Their rows are pending until it answers or its time is up.
//
// This is the page's side: it holds the latest results, and replaces a worker
// that is stuck, no longer wanted, or didn't load (lane.ts). It must not
// import the Compute Engine, which is most of the app's size.

import type { Answer } from '../computeEngine';
import { RecentMap } from '../remembered';
import type { RowResult } from '../rows';
import { Lane, LOADING_MS, type WorkerLike } from './lane';
import type { AnsweredRow, FromQuick, FromSlow, RowsRequest, ToQuick, ToSlow, Work } from './messages';
import { savedResults, type SavedResults } from './savedResults';

// How long a worker may go without a word before it is taken for stuck: past
// its limits (quick.ts, slow.ts), which some of the engine's steps don't heed.
export const QUICK_STUCK_MS = 1_500;
export const SLOW_STUCK_MS = 12_000;
// How long until a worker that didn't load is tried again.
export const RETRY_MS = 5_000;
// A slow worker with nothing to do is ended, for the memory its engine takes.
export const IDLE_MS = 30_000;
// How long the last results stand in for the ones asked for. Past the quick
// worker's limits, so one slow row doesn't set every other row waiting.
export const LATE_MS = 500;

type Workers = {
  quick(): WorkerLike<ToQuick, FromQuick>;
  slow(): WorkerLike<ToSlow, FromSlow>;
};

export type Results = {
  /** The latest results, by row id. */
  rows: ReadonlyMap<number, AnsweredRow>;
  /** Whether they are out of date, and the ones asked for are late. */
  late: boolean;
};

export const NO_RESULTS: Results = { rows: new Map(), late: false };

const UNAVAILABLE: RowResult = { result: 'error', source: 'error', reason: 'unavailable' };

export class BackgroundEvaluator {
  private results = NO_RESULTS;
  private readonly listeners = new Set<() => void>();

  private request: { id: number; request: RowsRequest } | null = null;
  private lateTimer: ReturnType<typeof setTimeout> | undefined;
  // The first request's results from the last visit, until there is another request.
  private restored: Results['rows'] | null = null;

  private readonly quick: Lane<ToQuick, FromQuick>;
  // What the quick worker is evaluating, by key.
  private working: string | null = null;
  // The quick worker didn't load, and will be tried again.
  private unavailable = false;
  // What a new quick worker has to be told: the slow one's answers, and what the last got stuck on.
  private readonly answers = new RecentMap<Answer>(500);
  private readonly stuckOn = new RecentMap<true>(500);

  private readonly slow: Lane<ToSlow, FromSlow>;
  private running: Work | null = null;
  private waiting: Work[] = [];
  // Set while the slow worker is left alone, after it couldn't be reached.
  private pause: ReturnType<typeof setTimeout> | undefined;

  constructor(workers: Workers, private readonly saved: SavedResults) {
    this.quick = new Lane(workers.quick, {
      ready: () => this.briefQuick(),
      message: (message) => this.hearQuick(message),
      failed: () => this.quickFailed(),
    });
    this.slow = new Lane(workers.slow, {
      ready: () => this.runNext(),
      message: (message) => this.hearSlow(message),
      failed: () => {
        // Stuck or crashed on its work, which it would be again; or it didn't load.
        if (this.running) this.finish({ failed: 'timed-out' });
        else this.slowUnavailable();
      },
    });
  }

  getResults = (): Results => this.results;

  /** Calls `listener` whenever the results change; returns the unsubscribe. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Evaluates these rows, in place of any before them. */
  evaluate(request: RowsRequest) {
    const saved = this.request === null ? this.saved.read(request) : null;
    this.request = { id: (this.request?.id ?? 0) + 1, request };
    this.restored = saved && byId(saved);
    if (this.unavailable) return this.publishUnavailable();
    this.quick.post({ type: 'rows', ...this.request });
    this.quick.start();
    if (this.restored) return this.publish({ rows: this.restored, late: false });
    this.lateTimer ??= setTimeout(() => this.publish({ ...this.results, late: true }), LATE_MS);
  }

  private publish(results: Results) {
    this.results = results;
    this.listeners.forEach((listener) => listener());
  }

  // --- The quick worker

  private briefQuick() {
    this.unavailable = false;
    this.stuckOn.forEach((_, key) => this.quick.post({ type: 'too-slow', key }));
    this.answers.forEach((answer, key) => this.quick.post({ type: 'answer', key, answer }));
    if (this.request) this.quick.post({ type: 'rows', ...this.request });
  }

  private hearQuick(message: FromQuick) {
    if (message.type === 'working') {
      this.working = message.key;
      this.quick.expectWithin(QUICK_STUCK_MS);
      return;
    }
    this.working = null;
    const current = message.id === this.request?.id;
    if (current) this.onTime();
    // A row still being worked out keeps the result it had.
    const rows = message.rows.map((row) => (row.result.source === 'pending' && this.restored?.get(row.id)) || row);
    this.publish({ rows: byId(rows), late: this.results.late && !current });
    if (current) this.save(message.rows);
    this.want(message.slow);
  }

  /** Saves the latest request's results, once they are all there. */
  private save(rows: AnsweredRow[]) {
    if (rows.some(({ result }) => result.source === 'pending' || result.reason === 'unavailable')) return;
    this.saved.write(this.request!.request, rows);
  }

  private onTime() {
    clearTimeout(this.lateTimer);
    this.lateTimer = undefined;
  }

  private quickFailed() {
    if (this.working !== null) {
      // Stuck or crashed on this: it goes to the slow worker, which holds up nothing else.
      this.stuckOn.set(this.working, true);
      this.working = null;
      this.quick.start();
    } else {
      this.unavailable = true;
      this.publishUnavailable();
      setTimeout(() => this.quick.start(), RETRY_MS);
    }
  }

  private publishUnavailable() {
    this.onTime();
    const rows = this.request?.request.rows ?? [];
    this.publish({ rows: byId(rows.map(({ id, latex }) => ({ id, latex, result: UNAVAILABLE }))), late: false });
  }

  // --- The slow worker

  /** Has the slow worker do this work, and nothing else it was doing. */
  private want(work: Work[]) {
    const unanswered = work.filter(({ key }) => {
      // Its answer crossed with these results, or the quick worker has since forgotten it.
      const answer = this.answers.get(key);
      if (answer !== undefined) this.quick.post({ type: 'answer', key, answer });
      return answer === undefined;
    });
    const running = this.running?.key;
    if (running !== undefined && !unanswered.some(({ key }) => key === running)) {
      this.running = null;
      this.slow.end();
    }
    this.waiting = unanswered.filter(({ key }) => key !== running);
    this.runNext();
  }

  private runNext() {
    if (this.running || this.pause !== undefined) return;
    if (!this.waiting.length) {
      if (this.slow.ready) this.slow.endAfter(IDLE_MS);
    } else if (!this.slow.ready) {
      this.slow.start();
    } else {
      this.running = this.waiting.shift()!;
      this.slow.post(this.running);
      this.slow.expectWithin(SLOW_STUCK_MS);
    }
  }

  private hearSlow(message: FromSlow) {
    if (message.type === 'answer') this.finish(message.answer);
    else if (message.type === 'waiting') this.slow.expectWithin(LOADING_MS);
    else this.slowUnavailable();
  }

  private finish(answer: Answer) {
    const { key } = this.running!;
    this.running = null;
    this.answers.set(key, answer);
    this.quick.post({ type: 'answer', key, answer });
    this.runNext();
  }

  /** Has the rows that wait for the slow worker say so, and tries it again in a while. */
  private slowUnavailable() {
    if (this.running) this.waiting.unshift(this.running);
    this.running = null;
    this.waiting.forEach(({ key }) => this.quick.post({ type: 'unavailable', key }));
    this.pause = setTimeout(() => {
      this.pause = undefined;
      this.runNext();
    }, RETRY_MS);
  }
}

const byId = (rows: AnsweredRow[]) => new Map(rows.map((row) => [row.id, row]));

/** The page's evaluator. Its workers start with the first evaluation. */
export const background = new BackgroundEvaluator({
  quick: () => new Worker(new URL('./quick.worker.ts', import.meta.url), { type: 'module' }),
  slow: () => new Worker(new URL('./slow.worker.ts', import.meta.url), { type: 'module' }),
}, savedResults);
