// The live sheets state, saved to storage (localStorage in the app).
//
// No browser globals here: the storage and the clock are passed in, so the
// saving rules are tested in Node. components/useSheets.ts makes the one
// store the app uses and connects it to the window.

import { parseSheets, serializeSheets, mergeFromOtherTab, initialSheets, type SheetsState } from './sheets';

export const SHEETS_KEY = 'formpad.sheets';
/** Saved data that couldn't be read is kept here, not thrown away. */
export const UNREADABLE_KEY = 'formpad.sheets.unreadable';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type SheetStore = {
  get(): SheetsState;
  subscribe(listener: () => void): () => void;
  /** Applies a change; a change that returns the same state does nothing. */
  update(change: (state: SheetsState, now: number) => SheetsState): void;
  /** Saves now, rather than after the delay (when the page is hidden). */
  flush(): void;
  /** Another tab saved `raw` under SHEETS_KEY. */
  receive(raw: string | null): void;
};

export function createSheetStore({
  storage,
  now = Date.now,
  saveDelay = 400,
  onError = (message: string, error?: unknown) => console.warn(`[sheets] ${message}`, error ?? ''),
}: {
  storage: KeyValueStorage | null;
  now?: () => number;
  /** Typing changes the rows on every key: save once it pauses. */
  saveDelay?: number;
  onError?: (message: string, error?: unknown) => void;
}): SheetStore {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let state = load();
  /** What this store last wrote, so its own write isn't read back as another tab's. */
  let written: string | null = null;

  function read(key: string): string | null {
    try { return storage?.getItem(key) ?? null; } catch (e) { onError(`couldn't read ${key}`, e); return null; }
  }

  function load(): SheetsState {
    const raw = read(SHEETS_KEY);
    const result = parseSheets(raw, now());
    if (result.ok) return result.state;
    onError(`saved sheets unreadable (${result.error}); kept a copy under ${UNREADABLE_KEY} and started fresh`);
    try { storage?.setItem(UNREADABLE_KEY, raw ?? ''); } catch (e) { onError('couldn\'t keep the unreadable copy', e); }
    return initialSheets(now());
  }

  function save() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (!storage) return;
    const raw = serializeSheets(state);
    if (raw === written) return;
    try {
      storage.setItem(SHEETS_KEY, raw);
      written = raw;
    } catch (e) {
      // Full or blocked: the sheets stay in memory, and the next change tries again.
      onError('couldn\'t save sheets', e);
    }
  }

  const notify = () => listeners.forEach((l) => l());

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(change) {
      const next = change(state, now());
      if (next === state) return;
      state = next;
      notify();
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(save, saveDelay);
    },
    flush: save,
    receive(raw) {
      if (raw === null || raw === written) return;
      const result = parseSheets(raw, now());
      if (!result.ok) return;
      state = mergeFromOtherTab(state, result.state);
      written = raw;
      notify();
    },
  };
}
