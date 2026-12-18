'use client';

// A small setting saved in localStorage: the same in every component that
// reads it, and kept in step with other tabs. Before hydration (and where
// storage is blocked) it is `fallback`.

import { useCallback, useSyncExternalStore } from 'react';

/** localStorage, or null where the browser blocks it (privacy settings). */
export function browserStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

const values = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();
const notify = (key: string) => listeners.get(key)?.forEach((l) => l());

function read<T>(key: string, parse: (v: unknown) => T | null, fallback: T): T {
  try { return parse(JSON.parse(browserStorage()?.getItem(key) ?? 'null')) ?? fallback; } catch { return fallback; }
}

/** `parse` turns what was saved into a T, or null when it isn't one. */
export function usePreference<T>(key: string, parse: (v: unknown) => T | null, fallback: T): [T, (next: T) => void] {
  const subscribe = useCallback((listener: () => void) => {
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) { values.delete(key); listener(); }
    };
    window.addEventListener('storage', onStorage);
    return () => { set.delete(listener); window.removeEventListener('storage', onStorage); };
  }, [key]);

  const value = useSyncExternalStore(subscribe, () => {
    if (!values.has(key)) values.set(key, read(key, parse, fallback));
    return values.get(key) as T;
  }, () => fallback);

  const setValue = useCallback((next: T) => {
    values.set(key, next);
    try { browserStorage()?.setItem(key, JSON.stringify(next)); } catch { /* full or blocked: in memory only */ }
    notify(key);
  }, [key]);

  return [value, setValue];
}
