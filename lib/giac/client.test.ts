import { beforeEach, describe, expect, it } from 'vitest';
import { askGiac, setGiacBackend, warmUpGiac } from './client';
import type { GiacRequest } from './engine';

// A Giac that answers at once, noting what it was asked.
let asked: GiacRequest[];
beforeEach(() => {
  asked = [];
  setGiacBackend({ run: async (request) => (asked.push(request), 'list[1.0]') });
});

describe('warmUpGiac', () => {
  it('asks Giac one quick thing, once', () => {
    warmUpGiac();
    warmUpGiac();
    expect(asked).toEqual([{ angle: 'rad', command: '0' }]);
  });

  it('keeps no answer for it', async () => {
    warmUpGiac();
    await Promise.resolve();
    expect(askGiac({ angle: 'rad', command: '0' })).toBeNull();
  });
});

describe('askGiac', () => {
  it('asks once, and has the answer once it has come', async () => {
    const request: GiacRequest = { angle: 'deg', command: 'evalf(solve(v_x=1,v_x))' };
    expect(askGiac(request)).toBeNull();
    expect(askGiac(request)).toBeNull();
    await new Promise((resolve) => setTimeout(resolve));
    expect(askGiac(request)).toBe('list[1.0]');
    expect(asked).toEqual([request]);
  });

  it('keeps answers apart by angle unit', async () => {
    askGiac({ angle: 'deg', command: 'c' });
    askGiac({ angle: 'rad', command: 'c' });
    expect(asked).toHaveLength(2);
  });
});
