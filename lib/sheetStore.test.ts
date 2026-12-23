import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSheet, currentSheet, deleteSheet, groupSheets, isEmptySheet, renameSheet, selectSheet, serializeSheets,
  setSheetRows, sheetPreview, type Sheet,
} from './sheets';
import { createSheetStore } from './sheetStore';
import { CURRENT_KEY, META_KEY, SHEET_PREFIX, RESULTS_KEY, SHEETS_KEY, STASH_PREFIX, UNREADABLE_KEY } from './sheetStorage';
import { createMemoryStorage, createTabs } from './sync/fakeServer';
import { isDirty, needsPush } from './sync/record';
import { reconcilePull, type ServerSheet } from './sync/protocol';

const T = new Date(2026, 11, 17, 15, 0).getTime();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (latex: string, id = 1) => ({ id, latex, committed: !!latex });
const sheet = (n: number, latex: string, updatedAt = T, name: string | null = null): Sheet =>
  ({ id: ID(n), name, rows: [row(latex)], createdAt: updatedAt, updatedAt });
const serverRow = (s: Sheet, seq: number, over: Partial<ServerSheet> = {}): ServerSheet => ({
  id: s.id, name: s.name, rows: s.rows, seq, deleted_at: null, purged_at: null,
  client_created_at: new Date(s.createdAt).toISOString(), client_updated_at: new Date(s.updatedAt).toISOString(), ...over,
});

let clock = T;
let ids = 100;
const make = (storage: ReturnType<typeof createMemoryStorage> | null, onError = vi.fn()) =>
  createSheetStore({ storage, now: () => clock, newId: () => ID(ids++), newRowId: () => ids++, onError });
type Store = ReturnType<typeof make>;
const type = (store: Store, latex: string, id = store.get().currentId) =>
  store.update((s, now) => setSheetRows(s, id, [row(latex)], now));
const saved = (storage: ReturnType<typeof createMemoryStorage>, id: string) => JSON.parse(storage.getItem(SHEET_PREFIX + id) ?? 'null');
const listed = (store: Store) => groupSheets(store.get(), clock).flatMap((g) => g.sheets.map((s) => sheetPreview(s)));
const pulled = (store: Store, ...rows: ServerSheet[]) =>
  store.commit((r) => reconcilePull(r, rows, { newId: () => ID(ids++), newRowId: () => ids++, now: clock }), rows[rows.length - 1].seq);

beforeEach(() => { clock = T; ids = 100; vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

describe('sheet store', () => {
  it('starts on one blank sheet, which is not saved', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    expect(store.get().sheets).toHaveLength(1);
    expect(isEmptySheet(currentSheet(store.get()))).toBe(true);
    store.flush();
    expect([...storage.data.keys()].filter((k) => k.startsWith(SHEET_PREFIX))).toEqual([]);
  });

  it('saves a sheet under its own key once typing pauses, and on flush', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    const id = store.get().currentId;
    type(store, '1');
    type(store, '12');
    expect(saved(storage, id)).toBeNull();
    vi.advanceTimersByTime(400);
    expect(saved(storage, id).sheet.rows[0].latex).toBe('12');
    expect(storage.getItem(CURRENT_KEY)).toBe(id);
    type(store, '123');
    store.flush();
    expect(saved(storage, id).sheet.rows[0].latex).toBe('123');
  });

  it('opens again on the sheets and the current sheet it had', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    type(store, 'first');
    store.update((s, now) => addSheet(s, now, ID(2)));
    type(store, 'second');
    store.update((s) => selectSheet(s, store.get().sheets.find((x) => sheetPreview(x) === 'first')!.id));
    store.flush();
    const again = make(storage);
    expect(sheetPreview(currentSheet(again.get()))).toBe('first');
    expect(again.get().sheets).toHaveLength(2);
  });

  it('notifies only on a real change', () => {
    const store = make(createMemoryStorage());
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((s) => s);
    expect(listener).not.toHaveBeenCalled();
    store.update((s, now) => addSheet(setSheetRows(s, s.currentId, [row('1')], now), now));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps working in memory when saving fails', () => {
    const onError = vi.fn();
    const storage = { ...createMemoryStorage(), length: 0, setItem: () => { throw new Error('QuotaExceededError'); } };
    const store = make(storage, onError);
    type(store, '1');
    store.flush();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/couldn't save formpad.sheet/), expect.any(Error));
    expect(sheetPreview(currentSheet(store.get()))).toBe('1');
  });

  it('works without storage', () => {
    const store = make(null);
    type(store, '1');
    store.flush();
    expect(sheetPreview(currentSheet(store.get()))).toBe('1');
  });

  it('leaves a record it cannot read where it is', () => {
    const storage = createMemoryStorage();
    storage.setItem(META_KEY, JSON.stringify({ version: 2, owner: null, cursor: 0 }));
    storage.setItem(SHEET_PREFIX + ID(1), '{broken');
    const onError = vi.fn();
    const store = make(storage, onError);
    expect(store.get().sheets).toHaveLength(1);
    expect(onError).toHaveBeenCalled();
    store.flush();
    expect(storage.getItem(SHEET_PREFIX + ID(1))).toBe('{broken');
  });
});

describe('sheets saved before sync', () => {
  it('become one key each, with nothing lost, and the old blob stays', () => {
    const storage = createMemoryStorage();
    const old = serializeSheets({ currentId: 'old-style-id', sheets: [
      sheet(1, 'a', T - 10, 'Named'), { ...sheet(2, 'b'), id: 'old-style-id' }, sheet(3, ''),
    ] });
    storage.setItem(SHEETS_KEY, old);
    const store = make(storage);
    expect(listed(store)).toEqual(['b', 'a']);
    expect(sheetPreview(currentSheet(store.get()))).toBe('b');
    expect(store.get().sheets.find((s) => s.name === 'Named')).toEqual(sheet(1, 'a', T - 10, 'Named'));
    expect(store.owner()).toBeNull();
    expect(storage.getItem(SHEETS_KEY)).toBe(old);
    expect(saved(storage, ID(1)).sheet.name).toBe('Named');
    // A second tab, or a reload, reads the same sheets under the same ids.
    expect(make(storage).get()).toEqual(store.get());
  });

  it('lose the old blob once they change owner, so signing out leaves no copy', () => {
    const blob = serializeSheets({ currentId: ID(1), sheets: [sheet(1, 'a')] });
    const added = createMemoryStorage();
    added.setItem(SHEETS_KEY, blob);
    make(added).adopt('user-1');
    expect(added.getItem(SHEETS_KEY)).toBeNull();

    const setAside = createMemoryStorage();
    setAside.setItem(SHEETS_KEY, blob);
    setAside.setItem(RESULTS_KEY, 'the results of a');
    expect(make(setAside).switchOwner('user-1', true)).toBe(true);
    expect(setAside.getItem(SHEETS_KEY)).toBeNull();
    expect(setAside.getItem(RESULTS_KEY)).toBeNull();
  });

  it('are not read again once migrated', () => {
    const storage = createMemoryStorage();
    storage.setItem(SHEETS_KEY, serializeSheets({ currentId: ID(1), sheets: [sheet(1, 'a')] }));
    const store = make(storage);
    store.update((s, now) => deleteSheet(s, ID(1), now, ID(5)));
    store.flush();
    expect(listed(make(storage))).toEqual([]);
  });

  it('unreadable: kept aside, and a fresh start', () => {
    const storage = createMemoryStorage();
    storage.setItem(SHEETS_KEY, '{broken');
    const onError = vi.fn();
    const store = make(storage, onError);
    expect(store.get().sheets).toHaveLength(1);
    expect(storage.getItem(UNREADABLE_KEY)).toBe('{broken');
    expect(onError).toHaveBeenCalled();
  });

  it('shown from memory when storage is too full to migrate, and tried again next time', () => {
    const storage = createMemoryStorage();
    storage.setItem(SHEETS_KEY, serializeSheets({ currentId: ID(1), sheets: [sheet(1, 'a')] }));
    const full = { ...storage, get length() { return storage.length; }, setItem: () => { throw new Error('full'); } };
    expect(listed(make(full))).toEqual(['a']);
    expect(storage.getItem(META_KEY)).toBeNull();
    expect(listed(make(storage))).toEqual(['a']);
  });
});

describe('the trash', () => {
  it('signed out: a deleted sheet is gone from storage, and Undo brings it back', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    type(store, 'keep me');
    const id = store.get().currentId;
    store.flush();
    store.update((s, now) => deleteSheet(s, id, now, ID(9)));
    store.flush();
    expect(listed(store)).toEqual([]);
    expect(saved(storage, id)).toBeNull();
    expect(store.get().currentId).toBe(ID(9));

    store.restore(id, true);
    store.flush();
    expect(listed(store)).toEqual(['keep me']);
    expect(store.get().currentId).toBe(id);
    expect(saved(storage, id).sheet.rows[0].latex).toBe('keep me');
    // The blank sheet it was on while deleted is gone again.
    expect(store.records().has(ID(9))).toBe(false);
  });

  it('signed in: a deleted sheet stays as a record until the server knows', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'synced'), 4));
    store.update((s) => selectSheet(s, ID(1)));
    store.update((s, now) => deleteSheet(s, ID(1), now, ID(9)));
    store.flush();
    expect(listed(store)).toEqual([]);
    expect(saved(storage, ID(1))).toMatchObject({ deleted: true, baseSeq: 4 });
    expect(needsPush(store.records().get(ID(1))!)).toBe(true);
    // Undo before it was pushed: as if nothing happened.
    store.restore(ID(1));
    expect(isDirty(store.records().get(ID(1))!)).toBe(false);
    expect(listed(store)).toEqual(['synced']);
  });

  it('leaving an emptied sheet that the server has trashes it', () => {
    const store = make(createMemoryStorage());
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'synced'), 4), serverRow(sheet(2, 'other'), 5));
    store.update((s) => selectSheet(s, ID(1)));
    type(store, '', ID(1));
    store.update((s) => selectSheet(s, ID(2)));
    expect(store.records().get(ID(1))).toMatchObject({ deleted: true });
  });
});

describe('what the server said', () => {
  it('is saved at once, cursor included, and the cursor never goes back', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'a'), 4), serverRow(sheet(2, 'b'), 7));
    expect(saved(storage, ID(2))).toMatchObject({ baseSeq: 7 });
    expect(JSON.parse(storage.getItem(META_KEY)!)).toMatchObject({ owner: 'user-1', cursor: 7 });
    pulled(store, serverRow(sheet(1, 'a2', T + 1), 5));
    expect(store.cursor()).toBe(7);
  });

  it('an empty sheet from another device is kept but not listed', () => {
    const store = make(createMemoryStorage());
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, ''), 4));
    expect(store.records().has(ID(1))).toBe(true);
    expect(store.get().sheets.map((s) => s.id)).not.toContain(ID(1));
  });

  it('the open sheet changing from elsewhere starts what shows it again; typing does not', () => {
    const store = make(createMemoryStorage());
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'a'), 4));
    store.update((s) => selectSheet(s, ID(1)));
    const before = store.epoch(ID(1));
    type(store, 'ab', ID(1));
    expect(store.epoch(ID(1))).toBe(before);
    pulled(store, serverRow({ ...sheet(1, 'a'), rows: [row('a'), row('theirs', 2)], updatedAt: T + 5 }, 6));
    expect(store.epoch(ID(1))).toBe(before + 1);
    expect(currentSheet(store.get()).rows.map((r) => r.latex)).toEqual(['ab', 'theirs']);
    // Only the name changed: nothing to start again.
    pulled(store, serverRow({ ...currentSheet(store.get()), name: 'Renamed' }, 8));
    expect(store.epoch(ID(1))).toBe(before + 1);
  });

  it('the open sheet deleted elsewhere: moves to the newest left, or a new one', () => {
    const store = make(createMemoryStorage());
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'a'), 4), serverRow(sheet(2, 'b', T - 50), 5));
    store.update((s) => selectSheet(s, ID(1)));
    pulled(store, serverRow(sheet(1, 'a'), 6, { deleted_at: new Date(T).toISOString() }));
    expect(store.get().currentId).toBe(ID(2));
    pulled(store, serverRow(sheet(2, ''), 7, { rows: [], deleted_at: 'x', purged_at: 'x' }));
    expect(isEmptySheet(currentSheet(store.get()))).toBe(true);
  });

  it('a tab showing a sheet follows it to a new id', () => {
    const store = make(createMemoryStorage());
    type(store, 'mine');
    const id = store.get().currentId;
    store.commit((r) => {
      const next = new Map(r);
      const record = next.get(id)!;
      next.delete(id);
      next.set(ID(50), { ...record, sheet: { ...record.sheet, id: ID(50) } });
      return { records: next, moved: [[id, ID(50)]], copies: [] };
    });
    expect(store.get().currentId).toBe(ID(50));
    expect(sheetPreview(currentSheet(store.get()))).toBe('mine');
  });
});

describe('two tabs', () => {
  function two() {
    const tabs = createTabs();
    const sa = tabs.storage(), sb = tabs.storage();
    const a = make(sa), b = make(sb);
    sa.attach(a); sb.attach(b);
    return { tabs, a, b };
  }

  it('each sees the other\'s sheets; neither overwrites the other\'s', () => {
    const { tabs, a, b } = two();
    type(a, 'from a');
    type(b, 'from b');
    a.flush(); b.flush();
    tabs.deliver();
    expect(listed(a).sort()).toEqual(['from a', 'from b']);
    expect(listed(b).sort()).toEqual(['from a', 'from b']);
    expect(sheetPreview(currentSheet(a.get()))).toBe('from a');
    expect(sheetPreview(currentSheet(b.get()))).toBe('from b');
  });

  it('the other tab\'s blank sheet is not taken', () => {
    const { tabs, a, b } = two();
    type(a, 'x');
    a.flush(); b.flush();
    tabs.deliver();
    expect(b.get().sheets).toHaveLength(2);
    expect(a.get().sheets).toHaveLength(1);
  });

  it('what is being typed here is not overwritten by another tab\'s save of the same sheet', () => {
    const { tabs, a, b } = two();
    type(a, 'one');
    const id = a.get().currentId;
    a.flush(); tabs.deliver();
    b.update((s) => selectSheet(s, id));
    type(a, 'typing here');
    b.update((s, now) => renameSheet(s, id, 'Named there', now));
    b.flush(); tabs.deliver();
    expect(currentSheet(a.get())).toMatchObject({ name: 'Named there', rows: [row('typing here')] });
    a.flush(); tabs.deliver();
    expect(currentSheet(b.get())).toMatchObject({ name: 'Named there', rows: [row('typing here')] });
  });

  it('a sheet deleted in one tab goes from the other, and comes back on Undo', () => {
    const { tabs, a, b } = two();
    type(a, 'x');
    const id = a.get().currentId;
    a.flush(); tabs.deliver();
    a.update((s, now) => deleteSheet(s, id, now));
    a.flush(); tabs.deliver();
    expect(listed(b)).toEqual([]);
    a.restore(id);
    a.flush(); tabs.deliver();
    expect(listed(b)).toEqual(['x']);
  });

  it('a push recorded by the leader tab does not undo, or fork, typing in another', () => {
    const { tabs, a: leader, b: editor } = two();
    leader.adopt('user-1'); tabs.deliver();
    type(editor, 'A');
    const id = editor.get().currentId;
    editor.flush(); tabs.deliver();
    type(editor, 'AB');
    // The leader pushed 'A' and the server answered with seq 8.
    pulled(leader, serverRow(leader.records().get(id)!.sheet, 8));
    tabs.deliver();
    editor.flush(); tabs.deliver();
    for (const tab of [leader, editor]) {
      expect(tab.records().size - (tab === leader ? 1 : 0)).toBe(1);
      expect(tab.records().get(id)).toMatchObject({ baseSeq: 8, sheet: { rows: [row('AB')] }, base: { rows: [row('A')] } });
    }
  });

  it('a tab saving over what the leader just recorded joins it instead', () => {
    const { tabs, a: leader, b: editor } = two();
    leader.adopt('user-1'); tabs.deliver();
    type(editor, 'A');
    const id = editor.get().currentId;
    editor.flush(); tabs.deliver();
    type(editor, 'AB');
    pulled(leader, serverRow(leader.records().get(id)!.sheet, 8));
    // The editor saves before the leader's write reaches it as an event.
    editor.flush();
    tabs.deliver();
    expect(editor.records().get(id)).toMatchObject({ baseSeq: 8, sheet: { rows: [row('AB')] } });
    expect(leader.records().get(id)).toMatchObject({ baseSeq: 8, sheet: { rows: [row('AB')] } });
  });

  it('the leader recording a push over typing it has not heard of yet keeps the typing', () => {
    const { tabs, a: leader, b: editor } = two();
    leader.adopt('user-1'); tabs.deliver();
    type(editor, 'A');
    const id = editor.get().currentId;
    editor.flush(); tabs.deliver();
    type(editor, 'AB');
    editor.flush();
    pulled(leader, serverRow({ ...leader.records().get(id)!.sheet }, 8));
    tabs.deliver();
    for (const tab of [leader, editor]) {
      expect(tab.records().get(id)).toMatchObject({ baseSeq: 8, sheet: { rows: [row('AB')] }, base: { rows: [row('A')] } });
    }
  });
});

describe('owners', () => {
  const account = (storage: ReturnType<typeof createMemoryStorage>) => JSON.parse(storage.getItem(META_KEY)!).owner;

  it('adopting: the signed-out sheets become the account\'s, all to push, pulled from 0', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    type(store, 'guest sheet');
    store.adopt('user-1');
    expect(account(storage)).toBe('user-1');
    expect(store.cursor()).toBe(0);
    expect([...store.records().values()].filter(needsPush)).toHaveLength(1);
  });

  it('keeping them on the device: set aside, and back after signing out', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    type(store, 'guest sheet');
    expect(store.switchOwner('user-1', true)).toBe(true);
    expect(listed(store)).toEqual([]);
    expect(store.owner()).toBe('user-1');
    expect(storage.getItem(STASH_PREFIX + 'guest')).not.toBeNull();
    pulled(store, serverRow(sheet(1, 'account sheet'), 3));
    expect(listed(store)).toEqual(['account sheet']);

    // Signing out drops the account's sheets from the device.
    store.switchOwner(null, false);
    expect(store.owner()).toBeNull();
    expect(listed(store)).toEqual(['guest sheet']);
    expect(storage.getItem(STASH_PREFIX + 'guest')).toBeNull();
    expect(storage.getItem(SHEET_PREFIX + ID(1))).toBeNull();
    expect(store.cursor()).toBe(0);
  });

  it('another account never gets the sheets of the one before; they wait for its return', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    store.adopt('user-1');
    pulled(store, serverRow(sheet(1, 'of user 1'), 3));
    type(store, 'unsent edit', ID(1));
    store.switchOwner('user-2', true);
    expect(listed(store)).toEqual([]);
    expect([...store.records().values()].filter(needsPush)).toEqual([]);
    type(store, 'of user 2');
    store.switchOwner('user-1', true);
    expect(listed(store)).toEqual(['unsent edit']);
    expect(needsPush(store.records().get(ID(1))!)).toBe(true);
    // Its sheets may have changed on the server meanwhile.
    expect(store.cursor()).toBe(0);
  });

  it('a switch cut short is finished on the next load, with one owner throughout', () => {
    const storage = createMemoryStorage();
    const store = make(storage);
    type(store, 'guest sheet');
    store.flush();
    // As switchOwner('user-1', true) does, stopped after setting the sheets aside and removing them.
    storage.setItem(STASH_PREFIX + 'guest', JSON.stringify([...store.records().values()]));
    for (const key of [...storage.data.keys()]) if (key.startsWith(SHEET_PREFIX)) storage.removeItem(key);
    const again = make(storage);
    expect(again.owner()).toBeNull();
    expect(listed(again)).toEqual(['guest sheet']);
  });

  it('other tabs start over when the owner changes, and drop what they had', () => {
    const tabs = createTabs();
    const sa = tabs.storage(), sb = tabs.storage();
    const a = make(sa), b = make(sb);
    sa.attach(a); sb.attach(b);
    a.adopt('user-1'); tabs.deliver();
    pulled(a, serverRow(sheet(1, 'account sheet'), 3)); tabs.deliver();
    expect(listed(b)).toEqual(['account sheet']);
    b.update((s) => selectSheet(s, ID(1)));
    type(b, 'typed as it signed out', ID(1));
    a.switchOwner(null, false);
    // b's save timer fires before the events arrive: it must not write the account's sheet back.
    b.flush();
    tabs.deliver();
    expect(b.owner()).toBeNull();
    expect(listed(b)).toEqual([]);
    expect(tabs.shared.getItem(SHEET_PREFIX + ID(1))).toBeNull();
  });
});
