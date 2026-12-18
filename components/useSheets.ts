'use client';

// The app's one sheets store (lib/sheetStore.ts), connected to the window:
// saved in localStorage, flushed when the page is hidden, and kept in step
// with other tabs. Also the modes preference, saved the same way.

import { useCallback, useSyncExternalStore } from 'react';
import { createSheetStore, SHEETS_KEY, type SheetStore } from '@/lib/sheetStore';
import { addSheet, deleteSheet, renameSheet, selectSheet, setSheetRows, type SheetsState } from '@/lib/sheets';
import { DEFAULT_MODES, type Modes } from '@/lib/modes';
import type { Row } from '@/lib/evaluateRows';

function localStorageOrNull(): Storage | null {
  try { return window.localStorage; } catch { return null; } // blocked (privacy settings)
}

let store: SheetStore | null = null;

function getStore(): SheetStore {
  if (store) return store;
  const s = createSheetStore({ storage: localStorageOrNull() });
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

// ── Modes: a preference, the same in every sheet ─────────────────────────────

const MODES_KEY = 'formpad.modes';
const modeListeners = new Set<() => void>();
let modes: Modes | null = null;

function readModes(): Modes {
  try {
    const v = JSON.parse(localStorageOrNull()?.getItem(MODES_KEY) ?? 'null');
    if (v && (v.angle === 'RAD' || v.angle === 'DEG') && (v.numberFormat === 'EXACT' || v.numberFormat === 'DEC')) {
      return { angle: v.angle, numberFormat: v.numberFormat };
    }
  } catch { /* unreadable: the defaults */ }
  return DEFAULT_MODES;
}

function subscribeModes(listener: () => void) {
  modeListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === MODES_KEY) { modes = readModes(); listener(); }
  };
  window.addEventListener('storage', onStorage);
  return () => { modeListeners.delete(listener); window.removeEventListener('storage', onStorage); };
}

export function useModes(): [Modes, (next: Modes) => void] {
  const value = useSyncExternalStore(subscribeModes, () => (modes ??= readModes()), () => DEFAULT_MODES);
  const set = useCallback((next: Modes) => {
    modes = next;
    try { localStorageOrNull()?.setItem(MODES_KEY, JSON.stringify(next)); } catch { /* in memory only */ }
    modeListeners.forEach((l) => l());
  }, []);
  return [value, set];
}
