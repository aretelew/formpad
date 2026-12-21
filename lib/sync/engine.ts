// Runs sync rounds between the sheet store and the account. The rules for
// what to send and what to make of the answers are protocol.ts; this decides
// when, and what to do when a round fails. docs/sync.md has the design.
//
// No browser or Supabase here: the transport, the clock, the timers, the
// random numbers and the lock are passed in (components/sheetSync.ts connects
// the real ones), so rounds are tested in Node against a fake server.
//
// - One round at a time: push what changed, 50 at a time, then pull from the
//   cursor until caught up. Asked again while one runs, it runs once more after.
// - Among the tabs of one account only the one holding the lock (the leader)
//   syncs by itself. The others save to storage, which the leader reads.
// - An edit is pushed once typing pauses, and at the latest some seconds after it began.
// - A round that fails for lack of a connection is tried again later, waiting
//   longer each time. One refused for who the user is stops sync until they
//   sign in again. Neither touches the sheets.

import { needsPush } from './record';
import type { SyncContext } from './merge';
import { applyPushResults, clearRejections, markSent, reconcilePull, selectChanges,
  type Change, type Outcome, type PushResult, type ServerSheet } from './protocol';
import type { SheetStore } from '../sheetStore';

export type SyncTransport = {
  /** rpc pull_sheets */
  pull(since: number, limit: number): Promise<ServerSheet[]>;
  /** rpc push_sheets, at most PUSH_LIMIT changes */
  push(changes: Change[]): Promise<PushResult[]>;
};

/** How a transport fails.
 *  - offline: the request may not have arrived, or the server is struggling. Try again later.
 *  - auth: the session is no good, even after refreshing it. Stop until there is a new one.
 *  - fatal: the server understood and refused, which a retry won't change (a bug). */
export class SyncError extends Error {
  constructor(public kind: 'offline' | 'auth' | 'fatal', message: string) { super(message); }
}

export type SyncPhase =
  /** No account. */
  | 'off'
  /** Another tab syncs. */
  | 'follower'
  | 'idle'
  | 'syncing'
  /** The last round didn't get through; it will be tried again. */
  | 'offline'
  /** Stopped until the user signs in again. */
  | 'auth'
  | 'error';

export const PUSH_LIMIT = 50;
export const PULL_LIMIT = 200;
/** After the last edit, and at most after the first. */
const PUSH_DELAY = 2_000, PUSH_MAX_WAIT = 10_000;
const RETRY_BASE = 1_000, RETRY_MAX = 60_000, FATAL_RETRY = 5 * 60_000;

export type SyncEngine = {
  /** Sync as `user`, once this tab holds the account's lock. The same user again: resume. */
  start(user: string): void;
  stop(): void;
  /** A round now, if this tab is the leader (and after the current one, if one is running). */
  request(): void;
  /** As request, when there is new reason to think it will work: back online, back in view. */
  wake(): void;
  /** A round now even if another tab is the leader: before signing out. */
  flush(): Promise<void>;
  phase(): SyncPhase;
};

type Timer = ReturnType<typeof setTimeout>;

export function createSyncEngine({
  store, transport, lock, newId, newRowId,
  now = Date.now,
  random = Math.random,
  setTimer = (run: () => void, ms: number): Timer => setTimeout(run, ms),
  clearTimer = (timer: Timer) => clearTimeout(timer),
  onPhase = () => {},
  onCopies = () => {},
  log = (message: string, error?: unknown) => console.warn(`[sync] ${message}`, error ?? ''),
}: {
  store: SheetStore;
  transport: SyncTransport;
  /** Calls `held` once nobody else holds `name`, and holds it until the promise settles (Web Locks). */
  lock: (name: string, held: () => Promise<void>) => void;
  newId: () => string;
  newRowId: () => number;
  now?: () => number;
  random?: () => number;
  setTimer?: (run: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer) => void;
  onPhase?: (phase: SyncPhase) => void;
  /** Conflict copies were made (their sheet ids). */
  onCopies?: (ids: string[]) => void;
  log?: (message: string, error?: unknown) => void;
}): SyncEngine {
  let user: string | null = null;
  /** Counts starts and stops: a round or a lock from an earlier one must not act. */
  let session = 0;
  let leader = false;
  let release: (() => void) | null = null;
  let phase: SyncPhase = 'off';
  let running: Promise<void> | null = null;
  let again = false;
  let failures = 0;
  let retryAt = 0;
  let timer: Timer | null = null;
  /** When the edits now waiting began. */
  let waitingSince: number | null = null;

  const ctx = (): SyncContext => ({ newId, newRowId, now: now() });
  const setPhase = (next: SyncPhase) => { if (next !== phase) { phase = next; onPhase(next); } };
  const hasWork = () => { for (const record of store.records().values()) if (needsPush(record)) return true; return false; };

  function schedule(at: number) {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => { timer = null; void run(); }, Math.max(0, at - now()));
  }
  function cancel() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function commit(mine: number, change: Parameters<SheetStore['commit']>[0], cursor?: number): Outcome | null {
    // Signed out or switched accounts while the request was away: the answer is for sheets no longer here.
    if (session !== mine || store.owner() !== user) return null;
    const outcome = store.commit(change, cursor);
    if (outcome.copies.length > 0) onCopies(outcome.copies);
    return outcome;
  }

  async function round() {
    const mine = session;
    waitingSince = null;
    setPhase('syncing');
    try {
      const changes = selectChanges(store.records());
      for (let i = 0; i < changes.length; i += PUSH_LIMIT) {
        const chunk = changes.slice(i, i + PUSH_LIMIT);
        if (chunk.some((c) => c.base_seq === null) && !commit(mine, (records) => markSent(records, chunk))) return;
        const results = await transport.push(chunk);
        if (!commit(mine, (records) => applyPushResults(records, chunk, results, ctx()))) return;
      }
      for (;;) {
        const rows = await transport.pull(store.cursor(), PULL_LIMIT);
        // The cursor moves only here, to the last row pulled: never from a push's answer.
        if (rows.length > 0 && !commit(mine, (records) => reconcilePull(records, rows, ctx()), rows[rows.length - 1].seq)) return;
        if (session !== mine) return;
        if (rows.length < PULL_LIMIT) break;
      }
      failures = 0;
      retryAt = 0;
      setPhase(leader ? 'idle' : 'follower');
    } catch (e) {
      if (session !== mine) return;
      const kind = e instanceof SyncError ? e.kind : 'fatal';
      if (kind === 'auth') { cancel(); setPhase('auth'); return; }
      failures++;
      // Full jitter: anywhere up to a cap that doubles each time, so many devices don't return at once.
      const wait = kind === 'offline' ? random() * Math.min(RETRY_MAX, RETRY_BASE * 2 ** failures) : FATAL_RETRY * (0.5 + random() / 2);
      if (kind === 'fatal') log('sync failed in a way retrying won\'t fix', e);
      retryAt = now() + wait;
      setPhase(kind === 'offline' ? 'offline' : 'error');
      if (leader) schedule(retryAt);
    }
  }

  /** Single flight: one round at a time; a request during one runs another after it. */
  function run(): Promise<void> {
    if (!user || phase === 'auth') return Promise.resolve();
    if (running) { again = true; return running; }
    cancel();
    running = (async () => {
      do { again = false; await round(); } while (again && user && failures === 0 && (phase as SyncPhase) !== 'auth');
    })().finally(() => {
      running = null;
      again = false;
      // An edit made meanwhile, a merge or a new id left something to send: as after any
      // change. After a failure the retry is already set.
      if (failures === 0) noteChange();
    });
    return running;
  }

  /** Something changed in the store: push once typing pauses, but not before a retry is due. */
  function noteChange() {
    if (!leader || running || phase === 'auth' || !hasWork()) return;
    const t = now();
    waitingSince ??= t;
    schedule(Math.max(Math.min(t + PUSH_DELAY, waitingSince + PUSH_MAX_WAIT), retryAt));
  }

  store.subscribe(noteChange);

  function stop() {
    session++;
    user = null;
    leader = false;
    release?.();
    release = null;
    cancel();
    failures = 0; retryAt = 0; waitingSince = null;
    setPhase('off');
  }

  return {
    start(next) {
      if (user === next) {
        // A new session for the same user: what stopped sync is gone.
        if (phase === 'auth') { setPhase(leader ? 'idle' : 'follower'); if (leader) void run(); }
        return;
      }
      stop();
      user = next;
      const mine = ++session;
      setPhase('follower');
      lock(`formpad-sync:${next}`, () => new Promise<void>((resolve) => {
        if (session !== mine) { resolve(); return; }
        leader = true;
        release = resolve;
        // A new leader tries what was refused once more: the plan may have changed.
        commit(mine, clearRejections);
        void run();
      }));
    },
    stop,
    request() { if (leader) void run(); },
    wake() {
      if (!leader || phase === 'auth') return;
      failures = 0;
      retryAt = 0;
      void run();
    },
    flush: () => run(),
    phase: () => phase,
  };
}
