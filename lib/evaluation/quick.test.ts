import { describe, expect, it } from 'vitest';
import type { Modes } from '../modes';
import type { Row } from '../rows';
import { QuickEvaluator } from './quick';

const modes: Modes = { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' };
const request = (...latex: string[]) => ({
  rows: latex.map((text, id): Row => ({ id, latex: text, committed: true })),
  modes,
  switched: new Set<number>(),
});
const shown = (evaluator: QuickEvaluator, ...latex: string[]) =>
  evaluator.evaluate(request(...latex)).rows.map(({ result }) => (result.source === 'pending' ? 'pending' : result.result));

// Far past any limit exactly, and quick in decimals.
const LONG_SUM = '\\sum_{n=1}^{5000}\\frac{1}{n^{2}}';
// No time at all: whatever checks the clock runs out.
const NO_TIME = { exact: 0.001, decimal: 0.001 };

describe('QuickEvaluator', () => {
  it('evaluates again only what a change affects', () => {
    const worked: string[] = [];
    const evaluator = new QuickEvaluator((key) => worked.push(JSON.parse(key)[2]));
    expect(shown(evaluator, 'a=3', 'b=4', 'a+1', 'b+1')).toEqual(['3', '4', '4', '5']);
    worked.length = 0;
    expect(shown(evaluator, 'a=5', 'b=4', 'a+1', 'b+1')).toEqual(['5', '4', '6', '5']);
    expect(worked.sort()).toEqual(['5', 'a+1']);
    worked.length = 0;
    expect(shown(evaluator, 'a=3', 'b=4', 'a+1', 'b+1')).toEqual(['3', '4', '4', '5']);
    expect(worked).toEqual([]);
  });

  it('keeps answers apart by number system', () => {
    const evaluator = new QuickEvaluator();
    const root = { rows: [{ id: 1, latex: '\\sqrt{-1}', committed: true }], modes, switched: new Set<number>() };
    expect(evaluator.evaluate(root).rows[0].result.result).toBe('undefined');
    expect(evaluator.evaluate({ ...root, modes: { ...modes, numbers: 'COMPLEX' } }).rows[0].result.result).toBe('i');
  });

  it('keeps answers apart by angle unit', () => {
    const evaluator = new QuickEvaluator();
    const sine = request('\\sin\\left(90\\right)');
    expect(evaluator.evaluate(sine).rows[0].result.result).toBe('0.8939966636');
    expect(evaluator.evaluate({ ...sine, modes: { ...modes, angle: 'DEG' } }).rows[0].result.result).toBe('1');
  });

  it('gives the decimal of a sum too long to work out exactly', () => {
    const evaluator = new QuickEvaluator(undefined, { exact: 50, decimal: 5_000 });
    expect(shown(evaluator, LONG_SUM)).toEqual(['1.644734087']);
  });

  it('leaves what takes too long to the slow worker, and the rest has its results', () => {
    const evaluator = new QuickEvaluator(undefined, NO_TIME);
    const { rows, slow } = evaluator.evaluate(request(LONG_SUM, '2'));
    expect(rows[0].result.source).toBe('pending');
    expect(rows[1].result.source).toBe('ce');
    expect(slow.map((work) => work.latex)).toEqual([LONG_SUM]);
  });

  it('asks for the same slow work until it is answered, trying it once', () => {
    const worked: string[] = [];
    const evaluator = new QuickEvaluator((key) => worked.push(key), NO_TIME);
    const [work] = evaluator.evaluate(request(LONG_SUM)).slow;
    expect(evaluator.evaluate(request(LONG_SUM)).slow).toEqual([work]);
    expect(worked).toHaveLength(1);
    evaluator.answer(work.key, { display: '1.6', exact: null, value: 1.6 });
    expect(evaluator.evaluate(request(LONG_SUM))).toMatchObject({ rows: [{ result: { result: '1.6' } }], slow: [] });
  });

  it('has the rows that use a slow row wait for it', () => {
    const evaluator = new QuickEvaluator();
    evaluator.leaveToSlow(JSON.stringify(['RAD', 'REAL', '7+1', {}]));
    const rows = ['b=a+1', 'a=7+1', '\\operatorname{ans}\\cdot2', 'b+1', '1+1'];
    expect(shown(evaluator, ...rows)).toEqual(['pending', 'pending', 'pending', 'pending', '2']);
    const [work] = evaluator.evaluate(request(...rows)).slow;
    evaluator.answer(work.key, { display: '8', exact: null, value: 8 });
    expect(shown(evaluator, ...rows)).toEqual(['9', '8', '16', '10', '2']);
  });

  it('says that a row took too long, entered or not', () => {
    const evaluator = new QuickEvaluator(undefined, NO_TIME);
    const rows = [{ id: 0, latex: LONG_SUM, committed: false }];
    const [work] = evaluator.evaluate({ ...request(), rows }).slow;
    evaluator.answer(work.key, { failed: 'timed-out' });
    expect(evaluator.evaluate({ ...request(), rows }).rows[0].result).toEqual({ result: 'error', source: 'error', reason: 'timed-out' });
  });

  it('needs the slow worker only for what the rows come to', () => {
    // Not for the sum with b still a letter, on the way to 1/n^2.
    const evaluator = new QuickEvaluator(undefined, NO_TIME);
    const sum = '\\sum_{n=1}^{5000}\\frac{1}{n^{b}}';
    const { slow } = evaluator.evaluate(request(sum, 'b=2'));
    expect(slow.map(({ latex, variables }) => [latex, variables])).toEqual([[sum, { b: 2 }]]);
  });

  it('shows nothing for a row still being typed, though it uses a pending one', () => {
    const evaluator = new QuickEvaluator();
    evaluator.leaveToSlow(JSON.stringify(['RAD', 'REAL', '7+1', {}]));
    expect(shown(evaluator, 'a=7+1', 'a+', 'a+1')).toEqual(['pending', '', 'pending']);
  });

  it('says that the slow worker can’t be reached, still needing it, until it answers', () => {
    const evaluator = new QuickEvaluator(undefined, NO_TIME);
    const [work] = evaluator.evaluate(request(LONG_SUM)).slow;
    evaluator.unavailable(work.key);
    const { rows, slow } = evaluator.evaluate(request(LONG_SUM));
    expect(rows[0].result).toEqual({ result: 'error', source: 'error', reason: 'unavailable' });
    expect(slow).toEqual([work]);
    evaluator.answer(work.key, { display: '1.6', exact: null, value: 1.6 });
    expect(shown(evaluator, LONG_SUM)).toEqual(['1.6']);
  });

  it('does not keep a solve still waiting for its answer', () => {
    const worked: string[] = [];
    const evaluator = new QuickEvaluator((key) => worked.push(key));
    const solve = '\\operatorname{solve}\\left(x^{2}=2,x\\right)';
    expect(shown(evaluator, solve)).toEqual(['pending']);
    expect(evaluator.evaluate(request(solve)).slow).toEqual([]);
    expect(worked).toHaveLength(2);
  });
});
