// The account's side of sync, as docs/database.md defines it: what pull_sheets
// and push_sheets carry, what to push, and the records after each answer.
// Pure functions; engine.ts runs the rounds.

import { parseRow } from '../sheets';
import type { Row } from '../evaluateRows';
import { contentOf, needsPush, sameContent, type Records, type SheetRecord } from './record';
import { rebase, type Merged, type ServerCopy, type SyncContext } from './merge';

/** A row of public.sheets, as pull_sheets and push_sheets return it. */
export type ServerSheet = {
  id: string;
  name: string | null;
  rows: unknown;
  client_created_at: string;
  client_updated_at: string;
  seq: number;
  deleted_at: string | null;
  purged_at: string | null;
};

/** One entry of push_sheets' p_changes. */
export type Change = {
  id: string;
  base_seq: number | null;
  name: string | null;
  rows: Row[];
  client_created_at: string;
  client_updated_at: string;
  deleted: boolean;
};

export type PushResult = { sheet_id: string; status: string; error: string | null; sheet: ServerSheet | null };

// The app's times are epoch milliseconds; the server's are ISO strings.
const toIso = (ms: number) => new Date(Number.isFinite(ms) && Math.abs(ms) < 8.64e15 ? ms : 0).toISOString();
const fromIso = (iso: string) => { const ms = Date.parse(iso); return Number.isFinite(ms) ? ms : 0; };

function fromServer(row: ServerSheet): ServerCopy {
  const rows = Array.isArray(row.rows) ? row.rows.map(parseRow).filter((r): r is Row => r !== null) : [];
  return {
    seq: row.seq,
    createdAt: fromIso(row.client_created_at),
    content: row.purged_at ? null : {
      name: typeof row.name === 'string' && row.name.trim() ? row.name : null,
      rows,
      deleted: row.deleted_at !== null,
      updatedAt: fromIso(row.client_updated_at),
    },
  };
}

export function toChange(record: SheetRecord): Change {
  return {
    id: record.sheet.id,
    base_seq: record.baseSeq,
    name: record.sheet.name,
    rows: record.sheet.rows,
    client_created_at: toIso(record.sheet.createdAt),
    client_updated_at: toIso(record.sheet.updatedAt),
    deleted: record.deleted,
  };
}

/** What to push, most recently changed first: if the plan has room for only
 *  some new sheets, the newest get it. The caller sends 50 at a time. */
export function selectChanges(records: Records): Change[] {
  return [...records.values()]
    .filter(needsPush)
    .sort((a, b) => b.sheet.updatedAt - a.sheet.updatedAt)
    .map(toChange);
}

export type Outcome = {
  records: Records;
  /** Sheets whose content now lives under another id ([from, to]): a tab showing one follows it. */
  moved: [string, string][];
  /** Ids of the conflict copies made. */
  copies: string[];
};

/** Past this many unanswered pushes of one new sheet, the oldest is forgotten (it then merges as unknown). */
const MAX_SENT = 20;

/** Before a push leaves: the new sheets in it are remembered as sent, each as
 *  the version it was. If the answer is lost, the server may still have them. */
export function markSent(records: Records, changes: Change[]): Outcome {
  const next = new Map(records);
  for (const change of changes) {
    const record = next.get(change.id);
    const at = fromIso(change.client_updated_at);
    if (!record || change.base_seq !== null || record.baseSeq !== null || record.sent.includes(at)) continue;
    next.set(change.id, { ...record, sent: [...record.sent, at].slice(-MAX_SENT) });
  }
  return { records: next, moved: [], copies: [] };
}

/** Forgets every refusal, so each is tried once more: a new session, or the plan may have changed. */
export function clearRejections(records: Records): Outcome {
  const next = new Map(records);
  for (const [id, record] of records) if (record.rejected) next.set(id, { ...record, rejected: null });
  return { records: next, moved: [], copies: [] };
}

/** Puts a rebased record (and its copy) into `next`. */
function settle(next: Map<string, SheetRecord>, out: Outcome, id: string, result: Merged) {
  if (result.record) next.set(id, result.record);
  else next.delete(id);
  if (result.copy) {
    next.set(result.copy.sheet.id, result.copy);
    out.copies.push(result.copy.sheet.id);
    // Whoever is typing in it keeps their text in front of them.
    out.moved.push([id, result.copy.sheet.id]);
  }
}

/** The records after push_sheets answered `changes` with `results`. */
export function applyPushResults(records: Records, changes: Change[], results: PushResult[], ctx: SyncContext): Outcome {
  const next = new Map(records);
  const out: Outcome = { records: next, moved: [], copies: [] };
  const sentAt = new Map(changes.map((c) => [c.id, fromIso(c.client_updated_at)]));

  for (const result of results) {
    const id = result.sheet_id;
    const record = next.get(id);
    if (!record) continue;
    // Kept here and marked, not sent again until it changes.
    const reject = (error: string) => {
      // A refused create wrote nothing, so there is nothing to delete either.
      if (record.deleted && record.baseSeq === null) { next.delete(id); return; }
      const rejected = { error, updatedAt: sentAt.get(id) ?? record.sheet.updatedAt };
      next.set(id, { ...record, rejected, sent: [] });
    };
    switch (result.status) {
      // Written, or already there (the retry of a push whose answer was lost).
      // Either way the server's copy is what was sent, which may no longer be what is here.
      case 'applied':
      case 'unchanged': {
        const server = result.sheet && fromServer(result.sheet);
        if (!server?.content || (record.baseSeq !== null && server.seq < record.baseSeq)) break;
        const base = sameContent(server.content, contentOf(record)) ? null : server.content;
        next.set(id, { ...record, baseSeq: server.seq, base, sent: [], rejected: null });
        break;
      }
      case 'conflict':
        if (result.sheet) settle(next, out, id, rebase(record, fromServer(result.sheet), ctx));
        else reject('conflict without the server\'s copy');
        break;
      // The server has no such sheet (it only happens if the database was
      // reset): create it again, unless it was being deleted anyway.
      case 'missing':
        if (record.deleted) next.delete(id);
        else next.set(id, { ...record, baseSeq: null, base: null, sent: [] });
        break;
      // The id is another account's. Nothing was written: take a new one.
      case 'id_taken': {
        const newId = ctx.newId();
        next.delete(id);
        next.set(newId, { ...record, sheet: { ...record.sheet, id: newId }, sent: [] });
        out.moved.push([id, newId]);
        break;
      }
      // Breaks a limit ('rejected'), or an answer this version doesn't know.
      default:
        reject(result.error ?? result.status);
    }
  }
  return out;
}

/** The records after pull_sheets returned `rows`. A sheet with no edits here
 *  becomes the server's; one with edits is merged with it now. */
export function reconcilePull(records: Records, rows: ServerSheet[], ctx: SyncContext): Outcome {
  const next = new Map(records);
  const out: Outcome = { records: next, moved: [], copies: [] };
  for (const row of rows) {
    const server = fromServer(row);
    const record = next.get(row.id);
    if (record) { settle(next, out, row.id, rebase(record, server, ctx)); continue; }
    // New here. The trash isn't shown yet, so it isn't kept.
    if (!server.content || server.content.deleted) continue;
    const { name, rows: sheetRows, updatedAt } = server.content;
    next.set(row.id, {
      sheet: { id: row.id, name, rows: sheetRows, createdAt: server.createdAt, updatedAt },
      deleted: false, baseSeq: server.seq, base: null, sent: [], rejected: null,
    });
  }
  return out;
}
