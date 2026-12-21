// An in-memory stand-in for the database's sync functions, for tests. It
// follows supabase/migrations/*_sheets_and_sync.sql (and the plan limit from
// *_billing.sql) branch by branch: one seq counter, pull by cursor with a
// limit, push judged change by change with the same statuses and in the same
// order of checks. Not used by the app.

import { MAX_LATEX, MAX_NAME, MAX_ROWS } from '../sheets';
import { SyncError, type SyncTransport } from './engine';
import type { Change, PushResult, ServerSheet } from './protocol';

type StoredSheet = ServerSheet & { owner_id: string };

const sameJson = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};
const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** The check constraints on public.sheets; the name of the first one broken. */
function brokenConstraint(name: string | null, rows: unknown): string | null {
  if (name !== null && (name.length < 1 || name.length > MAX_NAME || name.trim() === '')) return 'sheets_name_length';
  if (!Array.isArray(rows)) return 'sheets_rows_is_array';
  if (rows.length > MAX_ROWS) return 'sheets_rows_count';
  if (JSON.stringify(rows).length > 262144) return 'sheets_rows_bytes';
  const ids = new Set<unknown>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) return 'sheets_rows_shape';
    const { id, latex, committed } = row as Record<string, unknown>;
    if (typeof id !== 'number' || typeof latex !== 'string' || latex.length > MAX_LATEX || typeof committed !== 'boolean') return 'sheets_rows_shape';
    ids.add(id);
  }
  return ids.size === rows.length ? null : 'sheets_rows_shape';
}

export function createFakeServer({ maxSheets = 100, now = () => Date.now() }: { maxSheets?: number; now?: () => number } = {}) {
  const sheets = new Map<string, StoredSheet>();
  let seq = 0;
  const stamp = () => new Date(now()).toISOString();
  const strip = (s: StoredSheet): ServerSheet => { const { owner_id: _, ...row } = copy(s); return row; };

  function push(user: string, changes: Change[]): PushResult[] {
    if (!Array.isArray(changes)) throw new SyncError('fatal', 'p_changes must be a JSON array');
    if (changes.length > 50) throw new SyncError('fatal', 'at most 50 changes per call');
    return copy(changes).map((change): PushResult => {
      const id = change.id;
      const base = change.base_seq ?? null;
      const name = change.name ?? null;
      const rows = change.rows ?? [];
      const deleted = change.deleted ?? false;
      const purged = (change as { purged?: boolean }).purged ?? false;
      const updated = change.client_updated_at ?? stamp();
      const result = (status: string, sheet: StoredSheet | null, error: string | null = null): PushResult =>
        ({ sheet_id: id, status, error, sheet: sheet && strip(sheet) });

      const stored = sheets.get(id);
      // Row-level security: another account's sheet is not there to be found.
      const cur = stored?.owner_id === user ? stored : undefined;
      if (!cur) {
        if (base !== null) return result('missing', null);
        // The triggers run before the insert meets the primary key.
        const broken = brokenConstraint(purged ? null : name, purged ? [] : rows);
        if (broken) return result('rejected', null, `new row for relation "sheets" violates check constraint "${broken}"`);
        if (!purged) {
          const count = [...sheets.values()].filter((s) => s.owner_id === user && s.purged_at === null).length;
          if (count >= maxSheets) return result('rejected', null, `sheet_limit_reached: the free plan allows ${maxSheets} sheets, including the trash`);
        }
        if (stored) return result('id_taken', null);
        const row: StoredSheet = {
          id, owner_id: user, name: purged ? null : name, rows: purged ? [] : rows,
          client_created_at: change.client_created_at ?? updated, client_updated_at: updated,
          seq: ++seq, deleted_at: deleted || purged ? stamp() : null, purged_at: purged ? stamp() : null,
        };
        sheets.set(id, row);
        return result('applied', row);
      }
      if ((purged && cur.purged_at !== null)
        || (!purged && cur.purged_at === null && cur.name === name && sameJson(cur.rows, rows)
          && (cur.deleted_at !== null) === deleted && sameInstant(cur.client_updated_at, updated))) {
        return result('unchanged', cur);
      }
      if (base !== cur.seq || cur.purged_at !== null) return result('conflict', cur);
      const broken = brokenConstraint(purged ? null : name, purged ? [] : rows);
      if (broken) return result('rejected', null, `new row for relation "sheets" violates check constraint "${broken}"`);
      const row: StoredSheet = {
        ...cur, name: purged ? null : name, rows: purged ? [] : rows, client_updated_at: updated,
        seq: ++seq, deleted_at: deleted || purged ? cur.deleted_at ?? stamp() : null, purged_at: purged ? stamp() : null,
      };
      sheets.set(id, row);
      return result('applied', row);
    });
  }

  function pull(user: string, since: number, limit: number): ServerSheet[] {
    return [...sheets.values()]
      .filter((s) => s.owner_id === user && s.seq > (since ?? 0))
      .sort((a, b) => a.seq - b.seq)
      .slice(0, Math.min(Math.max(limit ?? 100, 1), 500))
      .map(strip);
  }

  return {
    /** The functions as `user` calls them. */
    as: (user: string): SyncTransport => ({
      pull: async (since, limit) => pull(user, since, limit),
      push: async (changes) => push(user, changes),
    }),
    /** Deletes a sheet for good, as the trash's 30-day job or a user does. */
    purge(id: string) {
      const cur = sheets.get(id);
      if (!cur || cur.purged_at !== null) return;
      sheets.set(id, { ...cur, name: null, rows: [], seq: ++seq, deleted_at: cur.deleted_at ?? stamp(), purged_at: stamp() });
    },
    /** A user's sheets as the table holds them. */
    sheets: (user: string): ServerSheet[] => [...sheets.values()].filter((s) => s.owner_id === user).map(strip),
    seq: () => seq,
  };
}

export type FakeServer = ReturnType<typeof createFakeServer>;

/** Storage as a browser gives it, in memory; several stores on one are several tabs. */
export function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, String(v)); },
    removeItem: (k: string) => { data.delete(k); },
  };
}

/** Several tabs on one storage. Each tab's writes reach the others as storage
 *  events when `deliver` is called, as a browser delivers them: later. */
export function createTabs() {
  const shared = createMemoryStorage();
  const tabs: { receive: (key: string | null) => void }[] = [];
  const queue: { from: number; key: string }[] = [];
  return {
    shared,
    /** The storage for the next tab; `attach` its store once made. */
    storage() {
      const from = tabs.length;
      tabs.push({ receive: () => {} });
      return {
        ...shared,
        get length() { return shared.length; },
        setItem: (k: string, v: string) => { if (shared.getItem(k) !== v) queue.push({ from, key: k }); shared.setItem(k, v); },
        removeItem: (k: string) => { if (shared.getItem(k) !== null) queue.push({ from, key: k }); shared.removeItem(k); },
        attach: (store: { receive: (key: string | null) => void }) => { tabs[from] = store; },
      };
    },
    deliver() {
      while (queue.length > 0) {
        const { from, key } = queue.shift()!;
        tabs.forEach((tab, i) => { if (i !== from) tab.receive(key); });
      }
    },
  };
}
