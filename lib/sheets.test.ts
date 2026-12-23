import { describe, expect, it } from 'vitest';
import {
  addSheet, clipName, createSheet, currentSheet, deleteSheet, groupSheets, initialSheets, isEmptySheet, isUntouched,
  isUuid, makeSheetId, parseSheet, parseSheets, renameSheet, selectSheet, serializeSheets, setSheetRows,
  sheetPreview, SHEETS_VERSION, type Sheet, type SheetsState,
} from './sheets';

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

  it('makes UUIDs, with or without crypto.randomUUID', () => {
    expect(isUuid(makeSheetId())).toBe(true);
    const crypto = globalThis.crypto;
    for (const stand of [{ getRandomValues: (b: Uint8Array) => crypto.getRandomValues(b) }, undefined]) {
      Object.defineProperty(globalThis, 'crypto', { value: stand, configurable: true });
      try {
        const a = makeSheetId(), b = makeSheetId();
        expect(isUuid(a) && isUuid(b) && a !== b).toBe(true);
      } finally {
        Object.defineProperty(globalThis, 'crypto', { value: crypto, configurable: true });
      }
    }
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
    it('stays on the current sheet when it is new and untouched', () => {
      const s = state('a', sheet('a', ''));
      expect(addSheet(s, T, 'b')).toBe(s);
    });
    it('leaves a sheet that was typed in and emptied again for a new one', () => {
      const emptied = setSheetRows(setSheetRows(state('a', sheet('a', '', T - 10)), 'a', [row('1')], T - 5), 'a', [row('')], T);
      const s = addSheet(emptied, T, 'b');
      expect(s.currentId).toBe('b');
      expect(s.sheets.map((x) => x.id)).toEqual(['b']);
    });
  });

  describe('listing a new sheet', () => {
    /** The ids the sidebar lists, in order. */
    const listed = (s: SheetsState) => groupSheets(s, T).flatMap((g) => g.sheets.map((x) => x.id));
    it('leaves a new sheet out until it is typed in', () => {
      const s = addSheet(state('a', sheet('a', '1', T - 10)), T, 'b');
      expect(isUntouched(currentSheet(s))).toBe(true);
      expect(listed(s)).toEqual(['a']);
      const typed = setSheetRows(s, 'b', [row('2')], T + 1);
      expect(listed(typed)).toEqual(['b', 'a']);
    });
    it('keeps it listed when it is emptied again', () => {
      const s = setSheetRows(setSheetRows(state('a', sheet('a', '', T - 10)), 'a', [row('1')], T - 5), 'a', [row('')], T);
      expect(listed(s)).toEqual(['a']);
    });
    it('lists it once it is named', () => {
      const s = renameSheet(state('a', sheet('a', '', T - 10)), 'a', 'Notes', T);
      expect(listed(s)).toEqual(['a']);
    });
    it('lists nothing on a first visit', () => {
      expect(groupSheets(initialSheets(T), T)).toEqual([]);
    });
  });

  describe('selectSheet', () => {
    it('drops the sheet it leaves when that sheet is empty', () => {
      const s = selectSheet(state('a', sheet('a', ''), sheet('b', '1')), 'b');
      expect(s).toEqual(state('b', sheet('b', '1')));
    });
    it('keeps the sheet it leaves when it has something', () => {
      expect(selectSheet(state('a', sheet('a', '1'), sheet('b', '2')), 'b').sheets).toHaveLength(2);
    });
    it('ignores an unknown id', () => {
      const s = state('a', sheet('a', '1'));
      expect(selectSheet(s, 'zzz')).toBe(s);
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
    it('round-trips; reading drops empty sheets that are not current', () => {
      const s = state('a', sheet('a', '1', T, 'Named'), sheet('e', ''), sheet('b', 'x'));
      const back = parseSheets(serializeSheets(s), T);
      expect(back).toEqual({ ok: true, state: state('a', sheet('a', '1', T, 'Named'), sheet('b', 'x')) });
    });
    it('nothing saved: a fresh state', () => {
      const r = parseSheets(null, T);
      expect(r.ok && r.state.sheets).toHaveLength(1);
    });
    it('reads a limit saved as letters', () => {
      const saved = sheet('a', 'lim_{x\\to0}x');
      expect(parseSheet(saved)?.rows[0].latex).toBe('\\lim_{x\\to0}x');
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
});

describe('clipName', () => {
  it('never leaves half an emoji, which the database refuses', () => {
    const name = 'a'.repeat(119) + '😀';
    expect(clipName(name)).toBe('a'.repeat(119));
    expect(clipName('a'.repeat(118) + '😀')).toBe('a'.repeat(118) + '😀');
  });
});
