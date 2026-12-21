// What the app keeps of each sheet for the account's sake: the sheet, and what
// the server last had of it (`baseSeq`, and `base` while the sheet differs).
// docs/sync.md has the design; merge.ts and protocol.ts change records.
//
// A record is dirty when it has no baseSeq (the server never had it) or it has
// a base (it differs from the server's copy). There are no counters: comparing
// with the server's copy is what survives two tabs editing and an edit made
// while a push is on its way.

import { isEmptySheet, sameRows, MAX_LATEX, MAX_ROWS, type Sheet } from '../sheets';
import type { Row } from '../evaluateRows';

/** What the two sides can disagree about. */
export type Content = { name: string | null; rows: Row[]; deleted: boolean; updatedAt: number };

export type SheetRecord = {
  sheet: Sheet;
  /** In the trash. */
  deleted: boolean;
  /** The server's seq for the copy this one was last in step with. null: the server never had it. */
  baseSeq: number | null;
  /** The server's copy at baseSeq, kept only while this one differs from it. */
  base: Content | null;
  /** While the server never answered for it (no baseSeq): the `updatedAt` of each
   *  version a push sent, so the server may have one of them. Empty otherwise. */
  sent: number[];
  /** The server refused it as it was at `updatedAt`. Changing the sheet tries again. */
  rejected: { error: string; updatedAt: number } | null;
};

export type Records = ReadonlyMap<string, SheetRecord>;

export const newRecord = (sheet: Sheet): SheetRecord =>
  ({ sheet, deleted: false, baseSeq: null, base: null, sent: [], rejected: null });

export const contentOf = (record: SheetRecord): Content =>
  ({ name: record.sheet.name, rows: record.sheet.rows, deleted: record.deleted, updatedAt: record.sheet.updatedAt });

export const sameDoc = (a: Content, b: Content) => a.name === b.name && sameRows(a.rows, b.rows);
export const sameContent = (a: Content, b: Content) =>
  sameDoc(a, b) && a.deleted === b.deleted && a.updatedAt === b.updatedAt;

export const isDirty = (record: SheetRecord) => record.baseSeq === null || record.base !== null;

export const isRejected = (record: SheetRecord) =>
  record.rejected !== null && record.rejected.updatedAt === record.sheet.updatedAt;

/** The record after a change made here: the server's copy is remembered the
 *  first time they part, and forgotten if they meet again (undoing a delete). */
export function withContent(record: SheetRecord, sheet: Sheet, deleted: boolean): SheetRecord {
  const next = { ...record, sheet, deleted };
  if (record.baseSeq === null) return next;
  const base = record.base ?? contentOf(record);
  return { ...next, base: sameContent(base, contentOf(next)) ? null : base };
}

/** Why the account can't take a sheet. */
type Refusal = keyof typeof REFUSALS;
const REFUSALS = {
  sheetLimit: 'your plan’s sheet limit is reached',
  rows: `it has more than ${MAX_ROWS} rows`,
  latex: `an expression is longer than ${MAX_LATEX.toLocaleString('en-US')} characters`,
  bytes: 'the sheet is too large',
};

/** A limit the server would refuse, which the app can see for itself. */
export function limitProblem(sheet: Sheet): Refusal | null {
  if (sheet.rows.length > MAX_ROWS) return 'rows';
  if (sheet.rows.some((row) => row.latex.length > MAX_LATEX)) return 'latex';
  return null;
}

/** The refusal behind push_sheets' error text, which names what was broken
 *  (docs/database.md). null: one this version doesn't know. */
function refusalIn(error: string): Refusal | null {
  if (error.startsWith('sheet_limit_reached')) return 'sheetLimit';
  if (error.includes('sheets_rows_count')) return 'rows';
  if (error.includes('sheets_rows_shape')) return 'latex';
  if (error.includes('sheets_rows_bytes')) return 'bytes';
  return null;
}

/** Has something the server should get, and nothing says it would be refused.
 *  A sheet nobody typed in is never sent, and neither is the deleting of a
 *  sheet the server never had. */
export function needsPush(record: SheetRecord): boolean {
  if (isRejected(record) || (!record.deleted && limitProblem(record.sheet))) return false;
  if (record.baseSeq === null) return record.deleted ? record.sent.length > 0 : !isEmptySheet(record.sheet);
  return record.base !== null;
}

/** Why a sheet is on this device only, in words for the user; null when it isn't. */
export function notSavedReason(record: SheetRecord): string | null {
  if (record.deleted) return null;
  const error = isRejected(record) ? record.rejected!.error : null;
  const refusal = error === null ? limitProblem(record.sheet) : refusalIn(error);
  if (refusal) return `Not saved to your account: ${REFUSALS[refusal]}.`;
  return error && `Not saved to your account (${error}).`;
}

/** How many sheets would be lost, or not deleted, if this device forgot them now. */
export function unsavedCount(records: Records): number {
  let count = 0;
  for (const record of records.values()) if (needsPush(record) || notSavedReason(record)) count++;
  return count;
}

/** Sheets that would be worth adding to an account: not the blank one. */
export function sheetCount(records: Records): number {
  let count = 0;
  for (const record of records.values()) if (!record.deleted && !isEmptySheet(record.sheet)) count++;
  return count;
}

/** Whether storage should hold it. Not a blank sheet the server never had, and
 *  not a trashed sheet once the server knows (it stays in memory, for Undo). */
export function isKept(record: SheetRecord): boolean {
  if (record.deleted) return record.baseSeq === null ? record.sent.length > 0 : record.base !== null;
  return !(record.baseSeq === null && record.sent.length === 0 && isEmptySheet(record.sheet));
}
