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

/** Another tab changed one. Always listening, so a setting nobody is reading right now isn't out of date later. */
let listening = false;
function listenToOtherTabs() {
  if (listening) return;
  listening = true;
  window.addEventListener('storage', (e) => {
    if (e.key === null || !values.has(e.key)) return;
    values.delete(e.key);
    notify(e.key);
  });
}

/** Saves a setting, from anywhere. null removes it: back to the fallback. */
export function setPreference(key: string, next: unknown) {
  if (next === null) values.delete(key);
  else values.set(key, next);
  try {
    if (next === null) browserStorage()?.removeItem(key);
    else browserStorage()?.setItem(key, JSON.stringify(next));
  } catch { /* full or blocked: in memory only */ }
  notify(key);
}

/** `parse` turns what was saved into a T, or null when it isn't one. */
export function usePreference<T>(key: string, parse: (v: unknown) => T | null, fallback: T): [T, (next: T) => void] {
  const subscribe = useCallback((listener: () => void) => {
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(listener);
    listenToOtherTabs();
    return () => { set.delete(listener); };
  }, [key]);

  const value = useSyncExternalStore(subscribe, () => {
    if (!values.has(key)) values.set(key, read(key, parse, fallback));
    return values.get(key) as T;
  }, () => fallback);

  const setValue = useCallback((next: T) => setPreference(key, next), [key]);

  return [value, setValue];
}
