// The live sheets, saved to storage (localStorage in the app).
//
// No browser globals here: the storage and the clock are passed in, so the
// saving rules are tested in Node. components/useSheets.ts makes the one
// store the app uses and connects it to the window.
//
// The interface sees a SheetsState (lib/sheets.ts) and changes it with that
// file's rules. Underneath, each sheet is a record (lib/sync/record.ts) that also
// holds what the account's sync needs, and sheets in the trash stay as
// records until the server knows. The sync engine reads the records and
// commits what the server answered.
//
// Tabs share the storage (lib/sheetStorage.ts), one key per sheet: a tab reads
// a sheet's key again before writing it and joins what another tab put there
// (joinRecords). A blank sheet the server never had isn't saved: only the tab
// showing it has it.

import { createSheet, isEmptySheet, makeSheetId, sameRows, type SheetsState } from './sheets';
import { makeRow } from './evaluateRows';
import { createSheetStorage, parseSaved, META_KEY, SHEET_PREFIX, type KeyValueStorage, type Meta } from './sheetStorage';
import { isKept, newRecord, withContent, type Records, type SheetRecord } from './sync/record';
import { joinRecords, type SyncContext } from './sync/merge';
import type { Outcome } from './sync/protocol';

export type SheetStore = {
  get(): SheetsState;
  subscribe(listener: () => void): () => void;
  /** Applies a change; a change that returns the same state does nothing. A
   *  sheet that leaves the state goes to the trash. */
  update(change: (state: SheetsState, now: number) => SheetsState): void;
  /** Takes a sheet back out of the trash, while this tab still has it (Undo). */
  restore(id: string, select?: boolean): void;
  /** Saves now, rather than after the delay (when the page is hidden). */
  flush(): void;
  /** Another tab wrote `key` (a storage event; null: it cleared everything). */
  receive(key: string | null): void;
  /** Counts up when a sheet's rows are replaced by something other than this
   *  tab's typing (a pull, a merge, another tab): what shows it starts again from them. */
  epoch(id: string): number;

  // For sync (lib/sync/engine.ts, lib/sync/account.ts) and signing in and out:
  records(): Records;
  /** The account the sheets belong to; null: nobody (signed out). */
  owner(): string | null;
  cursor(): number;
  /** Applies what the server said, saved at once. The cursor only moves forward. */
  commit(change: (records: Records) => Outcome, cursor?: number): Outcome;
  /** The signed-out sheets become this account's, to be pushed. */
  adopt(owner: string): void;
  /** Hands the device to another owner (null: signed out). The sheets of the
   *  owner leaving are set aside for their return (`keep`) or dropped; the new
   *  owner's, if set aside earlier, come back. false: couldn't, nothing changed. */
  switchOwner(owner: string | null, keep: boolean): boolean;
};

export function createSheetStore({
  storage,
  now = Date.now,
  saveDelay = 400,
  newId = makeSheetId,
  newRowId = () => makeRow().id,
  onError = (message: string, error?: unknown) => console.warn(`[sheets] ${message}`, error ?? ''),
}: {
  storage: KeyValueStorage | null;
  now?: () => number;
  /** Typing changes the rows on every key: save once it pauses. */
  saveDelay?: number;
  newId?: () => string;
  newRowId?: () => number;
  onError?: (message: string, error?: unknown) => void;
}): SheetStore {
  const saved = createSheetStorage(storage, onError);
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let records = new Map<string, SheetRecord>();
  let currentId = '';
  let meta: Meta = { owner: null, cursor: 0 };
  /** Each sheet's key as this store last read or wrote it: anything else there is another tab's. */
  let seen = new Map<string, string>();
  /** Sheets changed in memory and not yet saved. Only these win over another tab's version. */
  let pending = new Set<string>();
  let savedCurrent: string | null = null;
  const epochs = new Map<string, number>();
  let view: SheetsState = { currentId, sheets: [] };

  const ctx = (): SyncContext => ({ newId, newRowId, now: now() });

  // ── Loading ──

  function load() {
    const unsaved = saved.migrate();
    saved.unstash();
    meta = saved.readMeta();
    records = new Map();
    seen = new Map();
    pending = new Set();
    for (const id of saved.sheetIds()) {
      const raw = saved.readSheet(id);
      const record = raw === null ? null : parseSaved(raw);
      if (!record || record.sheet.id !== id) { onError(`couldn't read the sheet ${id}; left as it is`); continue; }
      records.set(id, record);
      seen.set(id, raw!);
    }
    for (const record of unsaved) {
      records.set(record.sheet.id, record);
      pending.add(record.sheet.id);
    }
    savedCurrent = saved.readCurrent();
    currentId = savedCurrent ?? '';
    repairCurrent();
    rebuild();
  }

  // ── The state the interface sees ──

  /** There is always a current sheet: the newest, or a new one. */
  function repairCurrent() {
    const current = records.get(currentId);
    if (current && !current.deleted) return;
    let newest: SheetRecord | null = null;
    for (const record of records.values()) {
      if (record.deleted || isEmptySheet(record.sheet)) continue;
      if (!newest || record.sheet.updatedAt > newest.sheet.updatedAt) newest = record;
    }
    if (!newest) {
      newest = newRecord(createSheet(now(), newId()));
      records.set(newest.sheet.id, newest);
    }
    currentId = newest.sheet.id;
  }

  /** Not the trash, and only the current sheet may be empty (lib/sheets.ts). */
  function rebuild() {
    const sheets = [];
    for (const record of records.values()) {
      if (!record.deleted && (record.sheet.id === currentId || !isEmptySheet(record.sheet))) sheets.push(record.sheet);
    }
    view = { currentId, sheets };
  }

  const notify = () => listeners.forEach((l) => l());

  function schedule() {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(save, saveDelay);
  }

  /** After the records or the current sheet changed in memory. */
  function changed() {
    repairCurrent();
    rebuild();
    notify();
    if (pending.size > 0 || currentId !== savedCurrent) schedule();
  }

  const bump = (id: string) => epochs.set(id, (epochs.get(id) ?? 0) + 1);

  /** Puts a sheet in the trash; one that is blank and was never sent is simply gone. */
  function trash(id: string) {
    const record = records.get(id);
    if (!record) return;
    if (isKept(record)) records.set(id, withContent(record, record.sheet, true));
    else records.delete(id);
    pending.add(id);
  }

  // ── Saving, and other tabs ──

  /** Joins what storage holds for a sheet (`raw`, written by another tab) with
   *  what this tab has. `mine` wins the content when it has unsaved changes.
   *  Returns whether what this tab has changed. */
  function joinStored(id: string, raw: string | null, preferMine: boolean): boolean {
    const mine = records.get(id);
    records = new Map(records);
    if (raw === null) {
      // Removed there: dropped, synced into the trash, or its owner left.
      seen.delete(id);
      if (preferMine || !mine) return false;
      records.delete(id);
      return true;
    }
    const last = seen.get(id);
    const ancestor = last === undefined ? null : parseSaved(last);
    seen.set(id, raw);
    const theirs = parseSaved(raw);
    if (!theirs) return false;
    // Nothing unsaved here: theirs, unless it was written from an older view of
    // the server than this tab has, which is then joined with no common ancestor.
    const joined = !mine || (!preferMine && (theirs.baseSeq ?? -1) >= (mine.baseSeq ?? -1))
      ? { record: theirs, copy: null }
      : joinRecords(preferMine ? ancestor : null, mine, theirs, ctx());
    if (joined.record) records.set(id, joined.record);
    else records.delete(id);
    if (joined.copy) {
      records.set(joined.copy.sheet.id, joined.copy);
      pending.add(joined.copy.sheet.id);
      // This tab's version became the copy: it stays in front of whoever is typing in it.
      if (currentId === id && joined.record === theirs) currentId = joined.copy.sheet.id;
    }
    // Merged here: storage should have the result.
    if (joined.record !== theirs) pending.add(id);
    if (mine && joined.record && !sameRows(mine.sheet.rows, joined.record.sheet.rows)) bump(id);
    return joined.record !== mine;
  }

  function save() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (!saved.available) { pending.clear(); return; }
    // Another tab handed the device to another owner: what is here isn't theirs to get.
    if (saved.readMeta().owner !== meta.owner) { reload(); return; }
    let joined = false;
    for (const id of [...pending]) {
      const raw = saved.readSheet(id);
      if (raw !== (seen.get(id) ?? null)) joined = joinStored(id, raw, true) || joined;
      const record = records.get(id);
      if (!record || !isKept(record)) {
        if (raw !== null) saved.removeSheet(id);
        seen.delete(id);
        pending.delete(id);
        continue;
      }
      const out = JSON.stringify(record);
      // Full or blocked: the sheet stays in memory, and the next change tries again.
      if (out !== raw && !saved.writeSheet(id, out)) continue;
      seen.set(id, out);
      pending.delete(id);
    }
    if (currentId !== savedCurrent && saved.writeCurrent(currentId)) savedCurrent = currentId;
    if (joined) { repairCurrent(); rebuild(); notify(); }
  }

  /** Starts over from storage: its owner changed under this tab. */
  function reload() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    const shown = currentId;
    load();
    if (currentId === shown) bump(shown);
    notify();
  }

  load();

  return {
    get: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(change) {
      const next = change(view, now());
      if (next === view) return;
      records = new Map(records);
      const kept = new Set<string>();
      for (const sheet of next.sheets) {
        kept.add(sheet.id);
        const record = records.get(sheet.id);
        if (record?.sheet === sheet && !record.deleted) continue;
        records.set(sheet.id, record ? withContent(record, sheet, false) : newRecord(sheet));
        pending.add(sheet.id);
      }
      for (const sheet of view.sheets) if (!kept.has(sheet.id)) trash(sheet.id);
      currentId = next.currentId;
      changed();
    },
    restore(id, select = false) {
      const record = records.get(id);
      if (!record?.deleted) return;
      records = new Map(records).set(id, withContent(record, record.sheet, false));
      pending.add(id);
      if (select && currentId !== id) {
        // As selecting it does: the blank sheet being left goes.
        const leaving = records.get(currentId);
        if (leaving && isEmptySheet(leaving.sheet)) trash(currentId);
        currentId = id;
      }
      changed();
    },
    flush: save,
    receive(key) {
      if (key === null) { reload(); return; }
      if (key === META_KEY) {
        const next = saved.readMeta();
        if (next.owner !== meta.owner) reload();
        else meta = { ...meta, cursor: Math.max(meta.cursor, next.cursor) };
        return;
      }
      if (!key.startsWith(SHEET_PREFIX)) return;
      const id = key.slice(SHEET_PREFIX.length);
      const raw = saved.readSheet(id);
      if (raw === (seen.get(id) ?? null)) return;
      if (joinStored(id, raw, pending.has(id))) changed();
      else if (pending.size > 0) schedule();
    },
    epoch: (id) => epochs.get(id) ?? 0,

    records: () => records,
    owner: () => meta.owner,
    cursor: () => meta.cursor,
    commit(change, cursor) {
      const before = records;
      const out = change(before);
      records = new Map(out.records);
      for (const [id, record] of records) {
        const was = before.get(id);
        if (was === record) continue;
        pending.add(id);
        if (was && !sameRows(was.sheet.rows, record.sheet.rows)) bump(id);
      }
      for (const id of before.keys()) if (!records.has(id)) pending.add(id);
      for (const [from, to] of out.moved) if (currentId === from) currentId = to;
      const moved = cursor !== undefined && cursor > meta.cursor;
      repairCurrent();
      rebuild();
      // The sheets first, the cursor after: cut short between the two, the next pull repeats, which is harmless.
      save();
      if (moved) { meta = { ...meta, cursor: cursor! }; saved.writeMeta(meta); }
      notify();
      return out;
    },
    adopt(owner) {
      meta = { owner, cursor: 0 };
      saved.adopt(owner);
      notify();
    },
    switchOwner(owner, keep) {
      save();
      if (!saved.handOver(meta.owner, owner, keep ? [...records.values()].filter(isKept) : [])) return false;
      pending.clear();
      reload();
      return true;
    },
  };
}
