import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Row } from '../rows';
import { BackgroundEvaluator, IDLE_MS, LATE_MS, QUICK_STUCK_MS, RETRY_MS, SLOW_STUCK_MS } from './background';
import { LOADING_MS, type Ready, type WorkerLike } from './lane';
import type { AnsweredRow, FromQuick, FromSlow, RowsRequest, ToQuick, ToSlow, Work } from './messages';

// A worker the test speaks for.
class FakeWorker<In, Out> implements WorkerLike<In, Out> {
  sent: In[] = [];
  ended = false;
  onmessage: WorkerLike<In, Out>['onmessage'] = null;
  onerror: WorkerLike<In, Out>['onerror'] = null;
  postMessage(message: In) { this.sent.push(message); }
  terminate() { this.ended = true; }
  say(data: Out | Ready) { this.onmessage?.({ data } as MessageEvent<Out | Ready>); }
  crash() { this.onerror?.({} as ErrorEvent); }
}

let quicks: FakeWorker<ToQuick, FromQuick>[];
let slows: FakeWorker<ToSlow, FromSlow>[];
let evaluator: BackgroundEvaluator;
/** What the last visit saved, and what this one does. */
let saved: { request: RowsRequest; rows: AnsweredRow[] } | null;
const quick = () => quicks[quicks.length - 1];
const slow = () => slows[slows.length - 1];

beforeEach(() => {
  vi.useFakeTimers();
  quicks = [];
  slows = [];
  saved = null;
  evaluator = new BackgroundEvaluator({
    quick: () => (quicks.push(new FakeWorker()), quick()),
    slow: () => (slows.push(new FakeWorker()), slow()),
  }, {
    read: () => saved?.rows ?? null,
    write: (request, rows) => { saved = { request, rows }; },
  });
});
afterEach(() => vi.useRealTimers());

const request = (...latex: string[]) => ({
  rows: latex.map((text, id): Row => ({ id, latex: text, committed: true })),
  modes: { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' } as const,
  switched: new Set<number>(),
});
const work = (key: string): Work => ({ key, latex: key, modes: { angle: 'RAD', numbers: 'REAL' }, variables: {} });
/** Results of the first request, which need the slow worker for these. */
const results = (...slowKeys: string[]): FromQuick => ({ type: 'results', id: 1, rows: [], slow: slowKeys.map(work) });
const resultOf = (id: number) => evaluator.getResults().rows.get(id)?.result;

/** Evaluates, with the quick worker loaded. */
function started(...latex: string[]) {
  evaluator.evaluate(request(...latex));
  quick().say({ type: 'ready' });
}

describe('BackgroundEvaluator', () => {
  it('sends the latest rows once the worker has loaded, then every change', () => {
    evaluator.evaluate(request('1'));
    evaluator.evaluate(request('1+1'));
    expect(quicks).toHaveLength(1);
    expect(quick().sent).toEqual([]);
    quick().say({ type: 'ready' });
    expect(quick().sent).toEqual([{ type: 'rows', id: 2, request: request('1+1') }]);
    evaluator.evaluate(request('1+2'));
    expect(quick().sent).toHaveLength(2);
  });

  it('tells its listeners of results', () => {
    const listener = vi.fn();
    const unsubscribe = evaluator.subscribe(listener);
    started('1+1');
    quick().say({ type: 'results', id: 1, rows: [{ id: 0, latex: '1+1', result: { result: '2', source: 'ce' } }], slow: [] });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(resultOf(0)).toEqual({ result: '2', source: 'ce' });
    unsubscribe();
    quick().say(results());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('starts no slow worker until something is slow', () => {
    started('1+1');
    quick().say(results());
    expect(slows).toHaveLength(0);
  });

  it('has the slow worker do one thing at a time, passing on its answers', () => {
    started('a', 'b');
    quick().say(results('a', 'b'));
    slow().say({ type: 'ready' });
    expect(slow().sent).toEqual([work('a')]);
    slow().say({ type: 'answer', key: 'a', answer: 'Undefined' });
    expect(quick().sent.at(-1)).toEqual({ type: 'answer', key: 'a', answer: 'Undefined' });
    expect(slow().sent).toEqual([work('a'), work('b')]);
  });

  it('keeps the slow work going while other rows change', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    quick().say(results('a'));
    quick().say(results('a', 'b'));
    expect(slows).toHaveLength(1);
    expect(slow().ended).toBe(false);
    expect(slow().sent).toEqual([work('a')]);
  });

  it('stops slow work no row wants any more', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    quick().say(results('b'));
    expect(slows).toHaveLength(2);
    expect(slows[0].ended).toBe(true);
    slow().say({ type: 'ready' });
    expect(slow().sent).toEqual([work('b')]);
  });

  it('answers again, without repeating the work, what the quick worker asks for again', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    slow().say({ type: 'answer', key: 'a', answer: null });
    const answer = { type: 'answer', key: 'a', answer: null };
    expect(quick().sent.filter((message) => message.type === 'answer')).toEqual([answer]);
    // It crossed with these results, or the quick worker has forgotten it: either way it isn't left waiting.
    quick().say(results('a'));
    expect(quick().sent.filter((message) => message.type === 'answer')).toEqual([answer, answer]);
    expect(slow().sent).toHaveLength(1);
  });

  it('ends a slow worker stuck past its limits, as having taken too long', () => {
    started('a', 'b');
    quick().say(results('a', 'b'));
    slow().say({ type: 'ready' });
    vi.advanceTimersByTime(SLOW_STUCK_MS);
    expect(slows[0].ended).toBe(true);
    expect(quick().sent.at(-1)).toEqual({ type: 'answer', key: 'a', answer: { failed: 'timed-out' } });
    slow().say({ type: 'ready' });
    expect(slow().sent).toEqual([work('b')]);
  });

  it('ends a slow worker with nothing to do', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    slow().say({ type: 'answer', key: 'a', answer: null });
    vi.advanceTimersByTime(IDLE_MS);
    expect(slow().ended).toBe(true);
  });

  it('says so while a slow worker can’t be loaded, and keeps trying', () => {
    started('a', 'b');
    quick().say(results('a', 'b'));
    slow().crash();
    expect(quick().sent.slice(1)).toEqual([{ type: 'unavailable', key: 'a' }, { type: 'unavailable', key: 'b' }]);
    // The rows still need it, which doesn't hurry the next try.
    quick().say(results('a', 'b'));
    expect(slows).toHaveLength(1);
    vi.advanceTimersByTime(RETRY_MS);
    expect(slows).toHaveLength(2);
    slow().say({ type: 'ready' });
    expect(slow().sent).toEqual([work('a')]);
  });

  it('gives slow work that waits for the solver the time to download it', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    slow().say({ type: 'waiting' });
    vi.advanceTimersByTime(SLOW_STUCK_MS * 2);
    expect(slow().ended).toBe(false);
  });

  it('asks again later, rather than keep as the answer, that the solver didn’t load', () => {
    started('a');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    slow().say({ type: 'unavailable' });
    expect(quick().sent.at(-1)).toEqual({ type: 'unavailable', key: 'a' });
    expect(slow().sent).toHaveLength(1);
    vi.advanceTimersByTime(RETRY_MS);
    expect(slow().sent).toEqual([work('a'), work('a')]);
  });

  it('calls the last results late once the next are, until those come', () => {
    started('a=1', 'a+1');
    quick().say(results());
    evaluator.evaluate(request('a=2', 'a+1'));
    evaluator.evaluate(request('a=23', 'a+1'));
    vi.advanceTimersByTime(LATE_MS - 1);
    expect(evaluator.getResults().late).toBe(false);
    vi.advanceTimersByTime(1);
    expect(evaluator.getResults().late).toBe(true);
    // Results, but not of the latest rows.
    quick().say({ type: 'results', id: 2, rows: [], slow: [] });
    expect(evaluator.getResults().late).toBe(true);
    quick().say({ type: 'results', id: 3, rows: [], slow: [] });
    expect(evaluator.getResults().late).toBe(false);
    vi.advanceTimersByTime(LATE_MS);
    expect(evaluator.getResults().late).toBe(false);
  });

  it.each(['is stuck', 'crashes'])('replaces a quick worker that %s, leaving that to the slow one', (how) => {
    started('a', 'b');
    quick().say(results('a'));
    slow().say({ type: 'ready' });
    slow().say({ type: 'answer', key: 'a', answer: null });
    quick().say({ type: 'working', key: 'b' });
    if (how === 'crashes') quick().crash();
    else vi.advanceTimersByTime(QUICK_STUCK_MS);
    expect(quicks).toHaveLength(2);
    expect(quicks[0].ended).toBe(true);
    quick().say({ type: 'ready' });
    expect(quick().sent).toEqual([
      { type: 'too-slow', key: 'b' },
      { type: 'answer', key: 'a', answer: null },
      { type: 'rows', id: 1, request: request('a', 'b') },
    ]);
  });

  it('leaves a quick worker alone between evaluations', () => {
    started('a');
    quick().say({ type: 'working', key: 'a' });
    quick().say(results());
    vi.advanceTimersByTime(LOADING_MS * 2);
    expect(quick().ended).toBe(false);
  });

  it('says the calculator couldn’t load, and tries again', () => {
    evaluator.evaluate(request('1+1'));
    quick().crash();
    expect(resultOf(0)).toEqual({ result: 'error', source: 'error', reason: 'unavailable' });
    evaluator.evaluate(request('1+2'));
    expect(evaluator.getResults().rows.get(0)?.latex).toBe('1+2');
    expect(quicks).toHaveLength(1);
    vi.advanceTimersByTime(RETRY_MS);
    quick().say({ type: 'ready' });
    expect(quick().sent).toEqual([{ type: 'rows', id: 2, request: request('1+2') }]);
  });

  it('takes a quick worker that never loads for one that didn’t', () => {
    evaluator.evaluate(request('1+1'));
    vi.advanceTimersByTime(LOADING_MS);
    expect(quicks[0].ended).toBe(true);
    expect(resultOf(0)?.reason).toBe('unavailable');
  });

  describe('with the results of the last visit', () => {
    const row = (id: number, latex: string, result: string): AnsweredRow =>
      ({ id, latex, result: result ? { result, source: 'ce' } : { result: '', source: 'pending' } });
    const answered = (id: number, slowKeys: string[], ...rows: AnsweredRow[]): FromQuick =>
      ({ type: 'results', id, rows, slow: slowKeys.map(work) });

    it('shows them until the engine has its own, however long it takes to load', () => {
      saved = { request: request('1+1'), rows: [row(0, '1+1', '2')] };
      evaluator.evaluate(request('1+1'));
      vi.advanceTimersByTime(LATE_MS * 4);
      expect(evaluator.getResults()).toMatchObject({ late: false });
      expect(resultOf(0)?.result).toBe('2');
      quick().say({ type: 'ready' });
      quick().say(answered(1, [], row(0, '1+1', '2.0')));
      expect(resultOf(0)?.result).toBe('2.0');
    });

    it('keeps a slow row’s while it is worked out again, but not once the rows change', () => {
      saved = { request: request('a'), rows: [row(0, 'a', '7')] };
      started('a');
      quick().say(answered(1, ['a'], row(0, 'a', '')));
      expect(resultOf(0)?.result).toBe('7');
      evaluator.evaluate(request('a', 'b'));
      quick().say(answered(2, ['a'], row(0, 'a', ''), row(1, 'b', '1')));
      expect(resultOf(0)?.source).toBe('pending');
    });

    it('saves the latest, once complete', () => {
      started('a');
      quick().say(answered(1, ['a'], row(0, 'a', '')));
      expect(saved).toBeNull();
      evaluator.evaluate(request('b'));
      quick().say(answered(1, [], row(0, 'a', '7')));
      expect(saved).toBeNull();
      quick().say(answered(2, [], row(0, 'b', '8')));
      expect(saved).toEqual({ request: request('b'), rows: [row(0, 'b', '8')] });
    });
  });
});
