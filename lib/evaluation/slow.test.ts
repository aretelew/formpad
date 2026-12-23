import { describe, expect, it } from 'vitest';
import type { Limits } from '../computeEngine';
import { setGiacBackend } from '../giac/client';
import type { FromSlow, Work } from './messages';
import { SlowEvaluator } from './slow';

const work = (latex: string): Work => ({ key: latex, latex, modes: { angle: 'RAD', numbers: 'REAL' }, variables: {} });
const SOLVE = work('\\operatorname{solve}\\left(x^{2}=4,x\\right)');

function evaluator(limits?: Limits) {
  const posted: FromSlow[] = [];
  return { posted, slow: new SlowEvaluator((message) => posted.push(message), limits) };
}

describe('SlowEvaluator', () => {
  it('answers', () => {
    const { posted, slow } = evaluator();
    slow.take(work('1+1'));
    expect(posted).toEqual([{ type: 'answer', key: '1+1', answer: { display: '2', exact: null, value: 2 } }]);
    // Done with: nothing to do when the solver answers another.
    slow.resume();
    expect(posted).toHaveLength(1);
  });

  it('gives up past its limits, and that is the answer', () => {
    const { posted, slow } = evaluator({ exact: 0.001, decimal: 0.001 });
    const sum = '\\sum_{n=1}^{5000}\\frac{1}{n^{2}}';
    slow.take(work(sum));
    expect(posted).toEqual([{ type: 'answer', key: sum, answer: { failed: 'timed-out' } }]);
  });

  it('waits for the solver, then answers', async () => {
    setGiacBackend({ run: async () => '[["-2","2"],[-2,2],[0,0]]' });
    const { posted, slow } = evaluator();
    slow.take(SOLVE);
    expect(posted).toEqual([{ type: 'waiting' }]);
    await new Promise((resolve) => setTimeout(resolve));
    slow.resume();
    expect(posted[1]).toMatchObject({ type: 'answer', key: SOLVE.key, answer: { value: null } });
  });

  it('has no answer when the solver doesn’t load', async () => {
    setGiacBackend({ run: async () => { throw new Error('offline'); } });
    const { posted, slow } = evaluator();
    slow.take(SOLVE);
    await new Promise((resolve) => setTimeout(resolve));
    slow.resume();
    expect(posted).toEqual([{ type: 'waiting' }, { type: 'unavailable' }]);
  });
});
