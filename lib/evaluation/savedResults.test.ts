import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnsweredRow, RowsRequest } from './messages';
import { savedResults } from './savedResults';

const request: RowsRequest = {
  rows: [{ id: 1, latex: 'a=2', committed: true }, { id: 2, latex: 'a+1', committed: false }],
  modes: { angle: 'RAD', numberFormat: 'DEC', numbers: 'REAL' },
  switched: new Set(),
};
const rows: AnsweredRow[] = [
  { id: 1, latex: 'a=2', result: { result: '2', source: 'ce' } },
  { id: 2, latex: 'a+1', result: { result: '3', source: 'ce' } },
];

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal('window', { localStorage: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } } });
});
afterEach(() => vi.unstubAllGlobals());

describe('savedResults', () => {
  it('has the results of the very same request', () => {
    expect(savedResults.read(request)).toBeNull();
    savedResults.write(request, rows);
    expect(savedResults.read(structuredClone(request))).toEqual(rows);
  });

  it.each<[string, Partial<RowsRequest>]>([
    ['a row changed', { rows: [{ id: 1, latex: 'a=3', committed: true }, request.rows[1]] }],
    ['a row was entered', { rows: [request.rows[0], { ...request.rows[1], committed: true }] }],
    ['the angle unit changed', { modes: { ...request.modes, angle: 'DEG' } }],
    ['the number system changed', { modes: { ...request.modes, numbers: 'COMPLEX' } }],
    ['a row shows its other form', { switched: new Set([1]) }],
  ])('has none once %s', (_, change) => {
    savedResults.write(request, rows);
    expect(savedResults.read({ ...request, ...change })).toBeNull();
  });

  it('does without storage, or with something else in it', () => {
    vi.stubGlobal('window', { localStorage: { getItem: () => '{oops', setItem: () => { throw new Error('full'); } } });
    savedResults.write(request, rows);
    expect(savedResults.read(request)).toBeNull();
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    expect(savedResults.read(request)).toBeNull();
  });
});
