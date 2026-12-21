// Two versions of one sheet made into one, by row id against what both came
// from. The server never merges, so this happens here: when its copy moved on
// while this one was edited (rebase), and between two tabs (joinRecords). If
// both sides changed the same row differently, both versions are kept, one of
// them as a new sheet, "… (conflict copy)".

import { clipName, isEmptySheet, sheetPreview, MAX_NAME, type Sheet } from '../sheets';
import type { Row } from '../evaluateRows';
import { latexToTitle, type TitleNode } from '../latexText';
import { contentOf, isDirty, newRecord, sameContent, sameDoc, withContent, type Content, type SheetRecord } from './record';

/** The server's copy of a sheet. `content` is null once it's deleted for good. */
export type ServerCopy = { seq: number; createdAt: number; content: Content | null };

const isBlank = (row: Row) => !row.latex.trim();
const byId = (rows: Row[]) => new Map(rows.map((row) => [row.id, row]));

/** Merges this device's edits (`local`) with the server's, both made from
 *  `base`, by row id. null: both changed the same row differently, so there
 *  is no merge that keeps both edits.
 *  - A change on one side is taken. Rows added on either side are kept; a row
 *    deleted on one side and edited on the other keeps the edit.
 *  - The name: this device's if it was changed here.
 *  - Trash: an edit beats it. Trashed here but edited on the server: the
 *    server's copy as it is. Trashed on the server but edited here: restored. */
export function merge3(base: Content, local: Content, server: Content, newRowId: () => number): Content | null {
  if (local.deleted && !base.deleted) return sameDoc(base, server) ? local : server;

  const B = byId(base.rows), L = byId(local.rows), S = byId(server.rows);
  // The server's rows in the server's order (the app never reorders rows)...
  const rows: Row[] = [];
  for (const s of server.rows) {
    const b = B.get(s.id), l = L.get(s.id);
    if (!l) {
      // Deleted here, unless it's the server's new row. Edited there: the edit stays.
      if (!b || b.latex !== s.latex) rows.push(s);
    } else if (!b) {
      // Both added a row under one id: the same row, or two (the local one is placed below).
      rows.push(l.latex === s.latex ? { ...s, committed: s.committed || l.committed } : s);
    } else {
      const here = l.latex !== b.latex, there = s.latex !== b.latex;
      if (here && there && l.latex !== s.latex) return null;
      const [taken, other] = here ? [l, s] : [s, l];
      rows.push({ ...taken, committed: taken.committed || (other.latex === taken.latex && other.committed) });
    }
  }

  // ...then this device's rows the server doesn't have, each after the row it follows here.
  // ↵ leaves a blank row below: when both sides have a new one, one is enough.
  let spareBlanks = server.rows.filter((s) => !B.has(s.id) && !L.has(s.id) && isBlank(s)).length;
  let after: number | null = null;
  for (const l of local.rows) {
    const b = B.get(l.id), s = S.get(l.id);
    let row: Row;
    if (s) {
      after = l.id;
      if (b || l.latex === s.latex) continue;
      row = { ...l, id: newRowId() };
    } else if (b) {
      // Deleted on the server. Edited here: the edit stays.
      if (l.latex === b.latex) continue;
      row = l;
    } else {
      if (isBlank(l) && spareBlanks > 0) { spareBlanks--; continue; }
      row = l;
    }
    rows.splice(after === null ? 0 : rows.findIndex((r) => r.id === after) + 1, 0, row);
    after = row.id;
  }

  const merged = {
    name: local.name !== base.name ? local.name : server.name,
    rows,
    deleted: !local.deleted && base.deleted ? false : server.deleted && sameDoc(base, local),
  };
  // Nothing of this device's left to send: it is the server's copy.
  if (sameDoc({ ...server, ...merged }, server) && merged.deleted === server.deleted) return server;
  return { ...merged, updatedAt: Math.max(local.updatedAt, server.updatedAt) };
}

const NOTHING: Content = { name: null, rows: [], deleted: false, updatedAt: 0 };

export type SyncContext = { newId: () => string; newRowId: () => number; now: number };

/** A sheet's title as plain text: its name, else its first expression. */
function titleOf(sheet: Sheet): string {
  if (sheet.name) return sheet.name;
  const text = (nodes: TitleNode[]): string => nodes.map((n) => (typeof n === 'string' ? n : (n.script === 'sup' ? '^' : '_') + text(n.children))).join('');
  const latex = sheetPreview(sheet);
  return (latex && text(latexToTitle(latex)).trim()) || 'Untitled';
}

const COPY_SUFFIX = ' (conflict copy)';

/** This device's version, as a new sheet beside the server's. */
function conflictCopy(record: SheetRecord, ctx: SyncContext): SheetRecord {
  const name = clipName(titleOf(record.sheet), MAX_NAME - COPY_SUFFIX.length) + COPY_SUFFIX;
  return newRecord({ id: ctx.newId(), name, rows: record.sheet.rows, createdAt: ctx.now, updatedAt: ctx.now });
}

/** `record` is null when the sheet is gone from here; `copy` is this side's
 *  version, kept as a new sheet, when the two couldn't be merged. */
export type Merged = { record: SheetRecord | null; copy: SheetRecord | null };

/** Brings a record up to the server's copy of it. The copy is
 *  also made when the server deleted for good a sheet that was edited here. */
export function rebase(record: SheetRecord, server: ServerCopy, ctx: SyncContext): Merged {
  // Not news: this device's own push coming back on a pull, or a late answer.
  if (record.baseSeq !== null && server.seq <= record.baseSeq) return { record, copy: null };

  if (server.content === null) {
    const hasEdits = isDirty(record) && !record.deleted && !isEmptySheet(record.sheet);
    return { record: null, copy: hasEdits ? conflictCopy(record, ctx) : null };
  }
  const settled = (content: Content, base: Content | null): SheetRecord => ({
    sheet: { ...record.sheet, name: content.name, rows: content.rows, updatedAt: content.updatedAt },
    deleted: content.deleted, baseSeq: server.seq, base, sent: [], rejected: null,
  });
  if (!isDirty(record)) return { record: settled(server.content, null), copy: null };

  // Never in step with the server, yet it has the sheet: an earlier push whose
  // answer was lost. If what it has is still a version sent from here, that is
  // the base. If another device changed it since, there is no knowing the
  // base: merged as if from nothing, every row of both is kept.
  const base = record.base ?? (record.sent.includes(server.content.updatedAt) ? server.content : NOTHING);
  const merged = merge3(base, contentOf(record), server.content, ctx.newRowId);
  if (!merged) return { record: settled(server.content, null), copy: conflictCopy(record, ctx) };
  return { record: settled(merged, sameContent(merged, server.content) ? null : server.content), copy: null };
}

/** Two tabs' versions of one record, when this tab has changes it hasn't
 *  saved. `ancestor` is what this tab last read or wrote in storage, which
 *  `mine` came from, and `theirs` is what storage holds now. The two are
 *  merged as changes to the ancestor; what the server is known to have comes
 *  from whichever knows more of it. If both changed the same row, that one
 *  keeps the id and the other's version becomes a copy, as with the server. */
export function joinRecords(ancestor: SheetRecord | null, mine: SheetRecord, theirs: SheetRecord, ctx: SyncContext): Merged {
  const [ahead, behind] = (mine.baseSeq ?? -1) > (theirs.baseSeq ?? -1) ? [mine, theirs] : [theirs, mine];
  // Nothing in common to compare with (this tab dropped the sheet, or never
  // saved it, and storage has it): each is edits on a copy of the server's.
  // The one behind is rebased onto what the other knows, as after a pull, and
  // then the two sets of edits are merged.
  if (!ancestor) {
    if (ahead.baseSeq === null) return { record: mine, copy: null };
    const server = ahead.base ?? contentOf(ahead);
    const rebased = rebase(behind, { seq: ahead.baseSeq, createdAt: ahead.sheet.createdAt, content: server }, ctx);
    if (!isDirty(ahead) || !rebased.record) return rebased;
    const both = merge3(server, contentOf(ahead), contentOf(rebased.record), ctx.newRowId);
    if (!both) return { record: ahead, copy: rebased.copy ?? conflictCopy(rebased.record, ctx) };
    const sheet = { ...ahead.sheet, name: both.name, rows: both.rows, updatedAt: both.updatedAt };
    return { record: withContent(ahead, sheet, both.deleted), copy: rebased.copy };
  }
  const merged = merge3(contentOf(ancestor), contentOf(mine), contentOf(theirs), ctx.newRowId);
  if (!merged) return { record: ahead, copy: conflictCopy(behind, ctx) };
  const sheet = { ...ahead.sheet, name: merged.name, rows: merged.rows, updatedAt: merged.updatedAt };
  const sent = ahead.baseSeq === null ? [...new Set([...ahead.sent, ...behind.sent])] : [];
  return { record: withContent({ ...ahead, sent }, sheet, merged.deleted), copy: null };
}
