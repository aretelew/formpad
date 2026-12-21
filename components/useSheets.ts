'use client';

// The app's one sheets store (lib/sheetStore.ts), connected to the window:
// saved in localStorage, flushed when the page is hidden, and kept in step
// with other tabs. components/sheetSync.ts connects it to the account.

import { useSyncExternalStore } from 'react';
import { createSheetStore, type SheetStore } from '@/lib/sheetStore';
import { addSheet, deleteSheet, renameSheet, selectSheet, setSheetRows, type SheetsState } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';
import { browserStorage } from './usePreference';

let store: SheetStore | null = null;

export function getStore(): SheetStore {
  if (store) return store;
  const storage = browserStorage();
  const s = createSheetStore({ storage });
  window.addEventListener('pagehide', s.flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') s.flush();
  });
  window.addEventListener('storage', (e) => {
    if (e.storageArea === storage) s.receive(e.key);
  });
  store = s;
  return s;
}

const subscribe = (listener: () => void) => getStore().subscribe(listener);

/** The sheets, or null before hydration (they live in the browser only). */
export function useSheets(): SheetsState | null {
  return useSyncExternalStore(subscribe, () => getStore().get(), () => null);
}

/** Changes when a sheet's rows are replaced from outside this tab's
 *  calculator (a sync, another tab): key the calculator by it, so it starts
 *  again from the new rows. */
export function useSheetEpoch(id: string | undefined): number {
  return useSyncExternalStore(subscribe, () => (id ? getStore().epoch(id) : 0), () => 0);
}

export const sheetActions = {
  setRows: (id: string, rows: Row[]) => getStore().update((s, now) => setSheetRows(s, id, rows, now)),
  select: (id: string) => getStore().update((s) => selectSheet(s, id)),
  add: () => getStore().update((s, now) => addSheet(s, now)),
  rename: (id: string, name: string) => getStore().update((s, now) => renameSheet(s, id, name, now)),
  /** To the trash. Returns whether it was the sheet being shown, for restore. */
  remove: (id: string): boolean => {
    const wasCurrent = getStore().get().currentId === id;
    getStore().update((s, now) => deleteSheet(s, id, now));
    return wasCurrent;
  },
  /** Undo of remove, while this tab is open. */
  restore: (id: string, select: boolean) => getStore().restore(id, select),
};
