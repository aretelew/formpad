import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSheet, createSheet, currentSheet, deleteSheet, groupSheets, initialSheets, isEmptySheet,
  mergeFromOtherTab, parseSheets, renameSheet, selectSheet, serializeSheets, setSheetRows,
  sheetPreview, SHEETS_VERSION, type Sheet, type SheetsState,
} from './sheets';
import { createSheetStore, SHEETS_KEY, UNREADABLE_KEY } from './sheetStore';

const T = new Date(2026, 11, 17, 15, 0).getTime(); // a Thursday afternoon, local time
const row = (latex: string, id = 1) => ({ id, latex, committed: !!latex });
const sheet = (id: string, latex: string, updatedAt = T, name: string | null = null): Sheet =>
  ({ id, name, rows: [row(latex)], createdAt: updatedAt, updatedAt });
const state = (currentId: string, ...sheets: Sheet[]): SheetsState => ({ currentId, sheets });

describe('sheets', () => {
  it('starts with one empty current sheet', () => {
    const s = initialSheets(T);
    expect(s.sheets).toHaveLength(1);
    expect(currentSheet(s).id).toBe(s.currentId);
    expect(isEmptySheet(currentSheet(s))).toBe(true);
  });

  it('a renamed sheet is not empty, even with no rows', () => {
    expect(isEmptySheet({ ...createSheet(T), name: 'Notes' })).toBe(false);
  });

  it('shows the first expression until it has a name', () => {
    const s = { ...sheet('a', ''), rows: [row(''), row('x^2'), row('y')] };
    expect(sheetPreview(s)).toBe('x^2');
    expect(sheetPreview(sheet('b', ' '))).toBeNull();
  });

  describe('setSheetRows', () => {
    it('keeps new rows and moves the sheet to now', () => {
      const s = setSheetRows(state('a', sheet('a', '1', T - 5)), 'a', [row('2', 1)], T);
      expect(s.sheets[0].rows[0].latex).toBe('2');
      expect(s.sheets[0].updatedAt).toBe(T);
    });
    it('returns the same state when nothing changed', () => {
      const r = [row('1', 1)];
      const s = state('a', { ...sheet('a', ''), rows: r });
      expect(setSheetRows(s, 'a', [{ ...r[0] }], T + 1)).toBe(s);
    });
  });

  describe('addSheet', () => {
    it('adds an empty sheet at the top and makes it current', () => {
      const s = addSheet(state('a', sheet('a', '1')), T, 'b');
      expect(s.currentId).toBe('b');
      expect(s.sheets.map((x) => x.id)).toEqual(['b', 'a']);
    });
    it('stays on the current sheet when it is already empty', () => {
      const s = state('a', sheet('a', ''));
      expect(addSheet(s, T, 'b')).toBe(s);
    });
    it('reopens the blank draft instead of making a second one', () => {
      const s = addSheet(state('a', sheet('a', '1', T), sheet('e', '', T - 100)), T + 5, 'b');
      expect(s.currentId).toBe('e');
      expect(s.sheets.map((x) => x.id)).toEqual(['a', 'e']);
      expect(s.sheets.find((x) => x.id === 'e')!.updatedAt).toBe(T + 5);
    });
  });

  describe('selectSheet', () => {
    it('keeps the sheet it leaves even when that sheet is empty', () => {
      const s = selectSheet(state('a', sheet('a', ''), sheet('b', '1')), 'b');
      expect(s).toEqual(state('b', sheet('a', ''), sheet('b', '1')));
    });
    it('keeps the sheet it leaves when it has something', () => {
      expect(selectSheet(state('a', sheet('a', '1'), sheet('b', '2')), 'b').sheets).toHaveLength(2);
    });
    it('ignores an unknown id', () => {
      const s = state('a', sheet('a', '1'));
      expect(selectSheet(s, 'zzz')).toBe(s);
    });
  });

  describe('one blank draft', () => {
    const draft = () => sheet('d', '', T - 5);
    it('clearing a sheet makes it the draft; the old draft goes', () => {
      const s = setSheetRows(state('a', sheet('a', '1'), draft()), 'a', [row('', 9)], T + 1);
      expect(s.sheets.map((x) => x.id)).toEqual(['a']);
    });
    it('renaming an empty sheet back to nothing makes it the draft; the old draft goes', () => {
      const s = renameSheet(state('a', { ...sheet('a', ''), name: 'Notes' }, draft()), 'a', '', T + 1);
      expect(s.sheets.map((x) => x.id)).toEqual(['a']);
    });
    it('an edit that leaves nothing empty keeps the same draft', () => {
      const s = setSheetRows(state('a', sheet('a', '1'), draft()), 'a', [row('2', 9)], T + 1);
      expect(s.sheets.map((x) => x.id)).toEqual(['a', 'd']);
    });
  });

  describe('renameSheet', () => {
    it('trims, and a blank name goes back to the preview', () => {
      let s = renameSheet(state('a', sheet('a', '1')), 'a', '  Physics  ', T);
      expect(s.sheets[0].name).toBe('Physics');
      s = renameSheet(s, 'a', '   ', T);
      expect(s.sheets[0].name).toBeNull();
    });
  });

  describe('deleteSheet', () => {
    it('deleting the current sheet moves to the most recently changed one', () => {
      const s = deleteSheet(state('a', sheet('a', '1', T), sheet('b', '2', T - 10), sheet('c', '3', T - 5)), 'a', T);
      expect(s.currentId).toBe('c');
    });
    it('deleting the last sheet leaves a fresh one', () => {
      const s = deleteSheet(state('a', sheet('a', '1')), 'a', T, 'new');
      expect(s.currentId).toBe('new');
      expect(isEmptySheet(currentSheet(s))).toBe(true);
    });
    it('deleting another sheet keeps the current one', () => {
      const s = deleteSheet(state('a', sheet('a', '1'), sheet('b', '2')), 'b', T);
      expect(s).toEqual(state('a', sheet('a', '1')));
    });
  });

  it('groups by local day, newest first', () => {
    const day = 24 * 3600 * 1000;
    const s = state('a',
      sheet('old', '1', T - 90 * day), sheet('a', '1', T), sheet('y', '1', T - day),
      sheet('w', '1', T - 3 * day), sheet('m', '1', T - 20 * day), sheet('a2', '1', T - 60_000));
    expect(groupSheets(s, T).map((g) => [g.label, g.sheets.map((x) => x.id)])).toEqual([
      ['Today', ['a', 'a2']],
      ['Yesterday', ['y']],
      ['Previous 7 days', ['w']],
      ['Previous 30 days', ['m']],
      ['Older', ['old']],
    ]);
  });

  describe('saving', () => {
    it('round-trips, keeping one blank draft', () => {
      const s = state('a', sheet('a', '1', T, 'Named'), sheet('e', ''), sheet('b', 'x'));
      expect(parseSheets(serializeSheets(s), T)).toEqual({ ok: true, state: s });
    });
    it('reading keeps only one empty sheet: the current one, else the newest', () => {
      const old = sheet('e1', '', T - 10), recent = sheet('e2', '', T - 1);
      const r1 = parseSheets(serializeSheets(state('a', sheet('a', '1'), old, recent)), T);
      expect(r1.ok && r1.state.sheets.map((s) => s.id)).toEqual(['a', 'e2']);
      const r2 = parseSheets(serializeSheets(state('e1', sheet('a', '1'), old, recent)), T);
      expect(r2.ok && r2.state.sheets.map((s) => s.id)).toEqual(['a', 'e1']);
    });
    it('nothing saved: a fresh state', () => {
      const r = parseSheets(null, T);
      expect(r.ok && r.state.sheets).toHaveLength(1);
    });
    it('unreadable data is an error, not an empty list', () => {
      expect(parseSheets('{not json', T).ok).toBe(false);
      expect(parseSheets('[]', T).ok).toBe(false);
      expect(parseSheets(JSON.stringify({ version: SHEETS_VERSION + 1, sheets: [] }), T).ok).toBe(false);
    });
    it('drops sheets it cannot read and duplicate ids; repairs a missing current id', () => {
      const raw = JSON.stringify({ version: 1, currentId: 'gone', sheets: [
        sheet('a', '1', T - 5), { id: 'bad', rows: 'x' }, sheet('a', 'dup'), sheet('b', '2', T),
      ] });
      const r = parseSheets(raw, T);
      expect(r.ok && r.state.sheets.map((s) => s.id)).toEqual(['a', 'b']);
      expect(r.ok && r.state.currentId).toBe('b');
    });
  });

  it("another tab's save keeps this tab's current sheet as it is here", () => {
    const mine = state('a', sheet('a', 'typing here'), sheet('b', 'old'));
    const theirs = state('b', sheet('a', 'stale'), sheet('b', 'new'), sheet('c', 'added'));
    const merged = mergeFromOtherTab(mine, theirs);
    expect(merged.currentId).toBe('a');
    expect(merged.sheets.map((s) => [s.id, s.rows[0].latex])).toEqual([['a', 'typing here'], ['b', 'new'], ['c', 'added']]);
  });

  it("drops the other tab's empty sheet when this tab is on one: only one may be empty", () => {
    const merged = mergeFromOtherTab(state('a', sheet('a', '')), state('e', sheet('e', ''), sheet('b', 'x')));
    expect(merged.sheets.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it("keeps the other tab's blank draft when this tab's sheet has something", () => {
    const merged = mergeFromOtherTab(state('a', sheet('a', '1')), state('e', sheet('e', ''), sheet('a', '1')));
    expect(merged.sheets.map((s) => s.id)).toEqual(['a', 'e']);
  });
});

describe('sheet store', () => {
  let data: Map<string, string>;
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  beforeEach(() => { data = new Map(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it('saves once typing pauses, and on flush', () => {
    const store = createSheetStore({ storage, now: () => T, saveDelay: 400 });
    const id = store.get().currentId;
    store.update((s, now) => setSheetRows(s, id, [row('1', 1)], now));
    store.update((s, now) => setSheetRows(s, id, [row('12', 1)], now));
    expect(data.get(SHEETS_KEY)).toBeUndefined();
    vi.advanceTimersByTime(400);
    expect(JSON.parse(data.get(SHEETS_KEY)!).sheets[0].rows[0].latex).toBe('12');

    store.update((s, now) => setSheetRows(s, id, [row('123', 1)], now));
    store.flush();
    expect(JSON.parse(data.get(SHEETS_KEY)!).sheets[0].rows[0].latex).toBe('123');
  });

  it('notifies only on a real change', () => {
    const store = createSheetStore({ storage, now: () => T });
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((s) => s);
    expect(listener).not.toHaveBeenCalled();
    store.update((s, now) => addSheet(setSheetRows(s, s.currentId, [row('1')], now), now));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps unreadable saved data aside and starts fresh', () => {
    data.set(SHEETS_KEY, '{broken');
    const onError = vi.fn();
    const store = createSheetStore({ storage, now: () => T, onError });
    expect(store.get().sheets).toHaveLength(1);
    expect(data.get(UNREADABLE_KEY)).toBe('{broken');
    expect(onError).toHaveBeenCalled();
  });

  it('keeps working in memory when saving fails', () => {
    const onError = vi.fn();
    const store = createSheetStore({
      storage: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } },
      now: () => T, onError,
    });
    store.update((s, now) => setSheetRows(s, s.currentId, [row('1')], now));
    store.flush();
    expect(onError).toHaveBeenCalledWith("couldn't save sheets", expect.any(Error));
    expect(sheetPreview(currentSheet(store.get()))).toBe('1');
  });

  it("takes another tab's save, but not its own echoed back", () => {
    const store = createSheetStore({ storage, now: () => T });
    store.update((s, now) => setSheetRows(s, s.currentId, [row('mine')], now));
    store.flush();
    const listener = vi.fn();
    store.subscribe(listener);
    store.receive(data.get(SHEETS_KEY)!);
    expect(listener).not.toHaveBeenCalled();

    const other = state('z', sheet('z', 'from the other tab'));
    store.receive(serializeSheets(other));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get().sheets.map((s) => s.id)).toContain('z');
    expect(sheetPreview(currentSheet(store.get()))).toBe('mine');
  });
});
