import { beforeAll, describe, expect, it } from 'vitest';
import { evaluateRows } from './evaluateRows';
import { settled, useGiacInNode } from './giac/inNode';
import type { Modes } from './modes';

// Rows with a solve, answered by Giac. In a file of their own: Giac, once
// loaded, answers every solve, and evaluateRows.test.ts needs one that waits.

const RAD: Modes = { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' };

describe('evaluateRows with Giac', () => {
  beforeAll(useGiacInNode);

  const solveRow = (equation: string, committed: boolean) => [
    { id: 0, latex: `\\operatorname{solve}\\left(${equation},x\\right)`, committed },
  ];
  const settle = (rows: ReturnType<typeof solveRow>) =>
    settled(() => {
      const [result] = evaluateRows(rows, RAD);
      return result.source === 'pending' ? 'Pending' : result;
    });

  it.each([
    [['x=5', '\\operatorname{solve}\\left(x^{2}=4,x\\right)'], '\\left[-2,\\ 2\\right]'],
    // The other letters keep their values.
    [['x=5', 'a=9', '\\operatorname{solve}\\left(x^{2}=a,x\\right)'], '\\left[-3,\\ 3\\right]'],
    [['speed=5', '\\operatorname{solve}\\left(speed^{2}=4,speed\\right)'], '\\left[-2,\\ 2\\right]'],
  ])('solves for a variable that has a value: %s', async (sheet, roots) => {
    const rows = sheet.map((latex, id) => ({ id, latex, committed: true }));
    const last = await settled(() => {
      const result = evaluateRows(rows, RAD).at(-1)!;
      return result.source === 'pending' ? 'Pending' : result;
    });
    expect(last.result).toBe(roots);
  });

  it('says why a solve failed', async () => {
    const floor = '\\operatorname{floor}\\left(x\\right)=3';
    expect(await settle(solveRow(floor, true))).toEqual({ result: 'error', source: 'error', reason: 'unsolved' });
  });

  it('shows numbers too large before the row is entered, and other failures only after', async () => {
    expect(await settle(solveRow('2x^{73}=9022342^{4234}', false))).toEqual({ result: 'error', source: 'error', reason: 'too-large' });
    // On the way to x=x^2-2: typing on fixes it.
    expect(await settle(solveRow('x=x', false))).toEqual({ result: '', source: '' });
  });
});
