'use client';

// Connects the sheets to the account in the browser: the engine
// (lib/sync/engine.ts) with Supabase as its transport and the window's events
// as its clock, and the session as the account whose sheets these are
// (lib/sync/account.ts). useSyncState is what the interface shows of it.
// docs/sync.md has the design.

import { useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { supabaseEnv } from '@/lib/supabase/env';
import { createSupabaseTransport } from '@/lib/supabase/syncTransport';
import { makeRow } from '@/lib/rows';
import { makeSheetId } from '@/lib/sheets';
import { createAccountSync, type AccountSync, type SignOutResult } from '@/lib/sync/account';
import { createSyncEngine, type SyncEngine, type SyncPhase } from '@/lib/sync/engine';
import { needsPush, notSavedReason } from '@/lib/sync/record';
import { forgetPlan } from './usePlan';
import { getStore } from './useSheets';
import { toast } from './Toast';

export type SyncState = {
  phase: SyncPhase;
  /** What the browser says; only a hint. */
  online: boolean;
  /** Sheets with changes on their way to the account. */
  waiting: number;
  /** Sheets the account can't take, by id, with why. */
  notSaved: ReadonlyMap<string, string>;
  /** Signed in on a device that has this many sheets of its own: asked before they are added. */
  importCount: number | null;
};

const OFF: SyncState = { phase: 'off', online: true, waiting: 0, notSaved: new Map(), importCount: null };

let state = OFF;
/** Both null until startSync, and for good without Supabase. */
let engine: SyncEngine | null = null;
let account: AccountSync | null = null;
const listeners = new Set<() => void>();

/** Recomputes what the interface shows; tells it only if something changed. */
function refresh() {
  const store = getStore();
  const signedIn = store.owner() !== null;
  let waiting = 0;
  const notSaved = new Map<string, string>();
  if (signedIn) {
    for (const record of store.records().values()) {
      const reason = notSavedReason(record);
      if (reason) notSaved.set(record.sheet.id, reason);
      else if (needsPush(record)) waiting++;
    }
  }
  const sameNotSaved = notSaved.size === state.notSaved.size && [...notSaved].every(([id, why]) => state.notSaved.get(id) === why);
  const next: SyncState = {
    phase: engine?.phase() ?? 'off',
    online: navigator.onLine,
    waiting,
    notSaved: sameNotSaved ? state.notSaved : notSaved,
    importCount: account?.importCount() ?? null,
  };
  if ((Object.keys(next) as (keyof SyncState)[]).every((key) => next[key] === state[key])) return;
  state = next;
  listeners.forEach((l) => l());
}

/** Starts sync for this tab. Called once the app is on screen; safe to call again. */
export function startSync() {
  if (engine || !supabaseEnv()) return;
  const supabase = createClient();
  const store = getStore();
  const sync = engine = createSyncEngine({
    store,
    transport: createSupabaseTransport(supabase),
    newId: makeSheetId,
    newRowId: () => makeRow().id,
    // One tab per account syncs: the one holding this lock, until it closes.
    // Without Web Locks every tab syncs, which is slower but safe.
    lock: (name, held) => { void (navigator.locks ? navigator.locks.request(name, held) : held()).catch(() => {}); },
    onPhase: refresh,
    onCopies: (ids) => {
      const name = getStore().records().get(ids[0])?.sheet.name;
      toast(ids.length === 1 && name
        ? `This sheet was changed on another device too. Your version is kept as “${name}”.`
        : 'Sheets were changed on another device too. Your versions are kept as conflict copies.', { timeout: 10_000 });
    },
  });
  const owner = account = createAccountSync({
    store,
    engine: sync,
    onFull: () => toast('This browser’s storage is full, so the sheets on this device couldn’t be set aside. Sync is off for now.'),
  });
  store.subscribe(refresh);

  // Auth events arrive while supabase-js holds its own lock: act after it lets go.
  let signedInAs: string | null = null;
  supabase.auth.onAuthStateChange((event, session) => {
    const userId = session?.user.id ?? null;
    const rewritten = userId !== signedInAs || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED';
    signedInAs = userId;
    if (userId && rewritten) {
      // Safari ends cookies a script wrote, as these may be, after 7 days: the server writes them again.
      void fetch('/auth/keep-session', { method: 'POST' })
        // Signed out meanwhile: that brought the session's cookies back.
        .then(() => { if (!signedInAs) return supabase.auth.signOut({ scope: 'local' }); })
        .catch(() => {});
    }
    setTimeout(() => { owner.setUser(userId); refresh(); }, 0);
  });

  // Only the leader tab syncs, and it may be in the background while this one
  // is looked at: a tab that wants a round asks all of them, and the leader runs it.
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('formpad-sync');
  if (channel) channel.onmessage = (e) => { if (e.data === 'wake') sync.wake(); else sync.request(); };
  const request = () => { sync.request(); channel?.postMessage('request'); };
  const wake = () => { sync.wake(); channel?.postMessage('wake'); };

  const visible = () => document.visibilityState === 'visible';
  window.addEventListener('online', () => { wake(); refresh(); });
  window.addEventListener('offline', refresh);
  window.addEventListener('focus', request);
  document.addEventListener('visibilitychange', () => {
    // Back in view: catch up, whatever failed before. Leaving: send what is waiting now.
    if (visible()) wake();
    else { store.flush(); request(); }
  });
  // No realtime channel yet: this is how a change made elsewhere arrives while the tab stays open.
  setInterval(() => { if (visible()) request(); }, 60_000);
  refresh();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useSyncState(): SyncState {
  return useSyncExternalStore(subscribe, () => state, () => OFF);
}

/** The answer to "Add N sheets from this device to your account?". */
export function answerImport(add: boolean) {
  account?.answerImport(add);
  refresh();
}

/** Signs out, unless sheets would be lost and it wasn't told to go ahead (lib/sync/account.ts). */
export async function signOut(evenIfUnsaved: boolean): Promise<SignOutResult> {
  if (!account) return { status: 'done' };
  const result = await account.signOut(async () => (await createClient().auth.signOut()).error?.message ?? null, evenIfUnsaved);
  if (result.status === 'done') forgetPlan();
  refresh();
  return result;
}
