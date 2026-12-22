import { describe, expect, it } from 'vitest';
import { RecentMap } from './remembered';

describe('RecentMap', () => {
  it('drops the entry unused the longest', () => {
    const map = new RecentMap<number>(2);
    map.set('a', 1);
    map.set('b', 2);
    map.get('a');
    map.set('c', 3);
    expect([map.has('a'), map.has('b'), map.has('c')]).toEqual([true, false, true]);
  });
});
