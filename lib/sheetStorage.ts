// How the sheets lie in storage (localStorage in the app), and whose they are.
// lib/sheetStore.ts holds the live sheets and decides what to save, and when.
//
// - One key per sheet, so two tabs changing different sheets never overwrite
//   each other. Beside them: the owner and the pull cursor, and the sheet last shown.
// - The sheets belong to one owner at a time: an account, or nobody (signed
//   out). When the owner changes, the leaving owner's are set aside (a stash)
//   or dropped; they are never handed to the next owner.
// - Storage can be missing, full or blocked: reads then give nothing and
//   writes return false, and the sheets live on in memory.

import { migrateV1, parseRecord } from './sync/saved';
import type { SheetRecord } from './sync/record';

/** The sheets as saved before sync: one blob. Read once, to migrate; left in place as a
 *  backup until the sheets first change owner (added to an account, or set aside at a
 *  sign-in or sign-out), so signing out on a shared computer leaves no copy behind. */
export const SHEETS_KEY = 'formpad.sheets';
/** Saved data that couldn't be read is kept here, not thrown away. */
export const UNREADABLE_KEY = 'formpad.sheets.unreadable';
/** One record per key: SHEET_PREFIX + the sheet's id. */
export const SHEET_PREFIX = 'formpad.sheet.';
/** { version, owner, cursor }. Its presence also says the old blob was migrated. */
export const META_KEY = 'formpad.sync';
/** The sheet this device last showed, to open on it again. */
export const CURRENT_KEY = 'formpad.current';
/** The results last shown (lib/evaluation/savedResults.ts), which have the sheet's rows in them. */
export const RESULTS_KEY = 'formpad.results';
/** An owner's sheets while another owner has the device: STASH_PREFIX + the user id, or 'guest'. */
export const STASH_PREFIX = 'formpad.stash.';

const META_VERSION = 2;

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key'> & { readonly length: number };

/** Whose sheets these are (null: nobody's, signed out), and how far their account was pulled. */
export type Meta = { owner: string | null; cursor: number };

export type SheetStorage = ReturnType<typeof createSheetStorage>;

/** Reads what a sheet's key holds; null if it can't be read. */
export function parseSaved(raw: string): SheetRecord | null {
  try { return parseRecord(JSON.parse(raw)); } catch { return null; }
}

export function createSheetStorage(storage: KeyValueStorage | null, onError: (message: string, error?: unknown) => void) {
  const stashKey = (owner: string | null) => STASH_PREFIX + (owner ?? 'guest');

  function read(key: string): string | null {
    try { return storage?.getItem(key) ?? null; } catch (e) { onError(`couldn't read ${key}`, e); return null; }
  }
  function write(key: string, value: string): boolean {
    if (!storage) return false;
    try { storage.setItem(key, value); return true; } catch (e) { onError(`couldn't save ${key}`, e); return false; }
  }
  function remove(key: string) {
    try { storage?.removeItem(key); } catch (e) { onError(`couldn't remove ${key}`, e); }
  }

  function sheetIds(): string[] {
    const ids: string[] = [];
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) {
        const key = storage!.key(i);
        if (key?.startsWith(SHEET_PREFIX)) ids.push(key.slice(SHEET_PREFIX.length));
      }
    } catch (e) { onError('couldn\'t list the saved sheets', e); }
    return ids;
  }

  /** Gives each record its key, unless the sheet has one already. false: not all fit. */
  const addSheets = (records: SheetRecord[]) => records.every((record) => {
    const key = SHEET_PREFIX + record.sheet.id;
    return read(key) !== null || write(key, JSON.stringify(record));
  });

  function readMeta(): Meta {
    try {
      const v = JSON.parse(read(META_KEY) ?? 'null');
      if (v && typeof v === 'object') return { owner: typeof v.owner === 'string' ? v.owner : null, cursor: typeof v.cursor === 'number' ? v.cursor : 0 };
    } catch { /* unreadable: as if nothing was synced */ }
    return { owner: null, cursor: 0 };
  }
  const writeMeta = (meta: Meta) => write(META_KEY, JSON.stringify({ version: META_VERSION, ...meta }));

  return {
    available: storage !== null,
    sheetIds,
    readSheet: (id: string) => read(SHEET_PREFIX + id),
    writeSheet: (id: string, raw: string) => write(SHEET_PREFIX + id, raw),
    removeSheet: (id: string) => remove(SHEET_PREFIX + id),
    readMeta,
    writeMeta,
    readCurrent: () => read(CURRENT_KEY),
    writeCurrent: (id: string) => write(CURRENT_KEY, id),

    /** Once: the sheets saved as one blob become one key each. Writing the meta
     *  key last makes a half-done migration start over, to the same result.
     *  Returns the sheets that must live in memory because storage is full. */
    migrate(): SheetRecord[] {
      if (!storage || read(META_KEY) !== null) return [];
      const raw = read(SHEETS_KEY);
      const result = migrateV1(raw);
      if (!result.ok) {
        onError(`saved sheets unreadable (${result.error}); kept a copy under ${UNREADABLE_KEY} and started fresh`);
        write(UNREADABLE_KEY, raw ?? '');
      } else {
        // Full: the old blob still has them.
        if (!addSheets(result.records)) return result.records;
        if (result.currentId) write(CURRENT_KEY, result.currentId);
      }
      writeMeta({ owner: null, cursor: 0 });
      return [];
    },

    /** The owner's sheets that were set aside come back. Also finishes a handOver that was cut short. */
    unstash() {
      const { owner } = readMeta();
      const raw = read(stashKey(owner));
      if (raw === null) return;
      let stashed: unknown;
      try { stashed = JSON.parse(raw); } catch { stashed = null; }
      const records = Array.isArray(stashed) ? stashed.map(parseRecord).filter((r): r is SheetRecord => r !== null) : [];
      // What the server has changed meanwhile is unknown: pull everything again.
      if (addSheets(records) && writeMeta({ owner, cursor: 0 })) remove(stashKey(owner));
    },

    /** The sheets here become `owner`'s. */
    adopt(owner: string) {
      writeMeta({ owner, cursor: 0 });
      remove(SHEETS_KEY);
    },

    /** Empties the device for `to`, setting aside `keep` for `from`'s return.
     *  false: there was no room to, and nothing changed. */
    handOver(from: string | null, to: string | null, keep: SheetRecord[]): boolean {
      if (keep.length > 0 && !write(stashKey(from), JSON.stringify(keep))) return false;
      // Each step leaves storage belonging to exactly one owner, so stopping
      // between any two never gives one owner's sheets to another. The cursor
      // goes first: sheets removed here must be pulled again if this owner returns.
      writeMeta({ owner: from, cursor: 0 });
      for (const id of sheetIds()) remove(SHEET_PREFIX + id);
      remove(CURRENT_KEY);
      remove(RESULTS_KEY);
      remove(SHEETS_KEY);
      writeMeta({ owner: to, cursor: 0 });
      return true;
    },
  };
}
