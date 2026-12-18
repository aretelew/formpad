'use client';

// The app's one sheets store (lib/sheetStore.ts), connected to the window:
// saved in localStorage, flushed when the page is hidden, and kept in step
// with other tabs.

import { useSyncExternalStore } from 'react';
import { createSheetStore, SHEETS_KEY, type SheetStore } from '@/lib/sheetStore';
import { addSheet, deleteSheet, renameSheet, selectSheet, setSheetRows, type SheetsState } from '@/lib/sheets';
import type { Row } from '@/lib/evaluateRows';
import { browserStorage } from './usePreference';

let store: SheetStore | null = null;

function getStore(): SheetStore {
  if (store) return store;
  const s = createSheetStore({ storage: browserStorage() });
  window.addEventListener('pagehide', s.flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') s.flush();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === SHEETS_KEY) s.receive(e.newValue);
  });
  store = s;
  return s;
}

const subscribe = (listener: () => void) => getStore().subscribe(listener);

/** The sheets, or null before hydration (they live in the browser only). */
export function useSheets(): SheetsState | null {
  return useSyncExternalStore(subscribe, () => getStore().get(), () => null);
}

export const sheetActions = {
  setRows: (id: string, rows: Row[]) => getStore().update((s, now) => setSheetRows(s, id, rows, now)),
  select: (id: string) => getStore().update((s) => selectSheet(s, id)),
  add: () => getStore().update((s, now) => addSheet(s, now)),
  rename: (id: string, name: string) => getStore().update((s, now) => renameSheet(s, id, name, now)),
  remove: (id: string) => getStore().update((s, now) => deleteSheet(s, id, now)),
};
