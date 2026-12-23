// Sheets: the user's saved calculator pages, listed in the sidebar.
//
// Pure functions over an immutable SheetsState, so every rule here is tested
// without a browser. lib/sheetStore.ts keeps the live state and saves it.
//
// Rules:
// - There is always a current sheet.
// - Only the current sheet may be empty. Leaving an empty sheet drops it, and
//   reading saved sheets or another tab's drops any other empty one, so the
//   list never fills with blank "Untitled" sheets.
// - A new sheet isn't listed until it's typed in or named (isUntouched): "New
//   sheet" stands for it, and pressing it again stays on it. Once listed, it
//   stays listed while it's current, even if emptied again.
// - A sheet's name is null until the user renames it; the sidebar then shows
//   its first expression instead.
//
// Signed in, the sheets are also kept in the account: lib/sync/record.ts holds what
// each one needs for that, beside the Sheet itself.

import { upgradeLatex } from './inputLatex';
import { makeRow, type Row } from './rows';

export type Sheet = {
  id: string;
  /** Set by the user. null: show the first expression. */
  name: string | null;
  rows: Row[];
  createdAt: number;
  /** Last change to the rows or name: orders the list and groups it by date. */
  updatedAt: number;
};

export type SheetsState = {
  currentId: string;
  sheets: Sheet[];
};

/** Bumped when the saved shape changes; parse() migrates older versions. */
export const SHEETS_VERSION = 1;

/** The limits the database holds a sheet to (docs/database.md). */
export const MAX_NAME = 120;
export const MAX_ROWS = 500;
export const MAX_LATEX = 4000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID.test(id);

/** 16 bytes as a version 4 UUID. */
export function uuidFromBytes(bytes: ArrayLike<number>): string {
  const hex = Array.from({ length: 16 }, (_, i) => {
    const byte = i === 6 ? (bytes[i] & 0x0f) | 0x40 : i === 8 ? (bytes[i] & 0x3f) | 0x80 : bytes[i] & 0xff;
    return byte.toString(16).padStart(2, '0');
  }).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Sheet ids: random UUIDs, so two tabs never make the same one and the
 *  database takes them as they are. randomUUID is missing outside secure
 *  contexts (http on a LAN address); the id is still a UUID there. */
export function makeSheetId(): string {
  const crypto = globalThis.crypto;
  if (crypto?.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return uuidFromBytes(bytes);
}

export function createSheet(now: number, id: string = makeSheetId()): Sheet {
  return { id, name: null, rows: [makeRow()], createdAt: now, updatedAt: now };
}

export function initialSheets(now: number, id?: string): SheetsState {
  const sheet = createSheet(now, id);
  return { currentId: sheet.id, sheets: [sheet] };
}

export const isEmptySheet = (sheet: Sheet) =>
  sheet.name === null && sheet.rows.every((row) => !row.latex.trim());

/** Made and not touched since: the new sheet "New sheet" stands for, not yet
 *  in the list. Typing, even typing then deleting, lists it. */
export const isUntouched = (sheet: Sheet) => isEmptySheet(sheet) && sheet.updatedAt === sheet.createdAt;

export function currentSheet(state: SheetsState): Sheet {
  // The invariant says it's there; fall back to the first rather than crash.
  return state.sheets.find((s) => s.id === state.currentId) ?? state.sheets[0];
}

/** The first expression, which stands in for a name until the user gives one. */
export function sheetPreview(sheet: Sheet): string | null {
  return sheet.rows.find((row) => row.latex.trim())?.latex ?? null;
}

/** Most recently changed first. */
const newestFirst = (sheets: Sheet[]) => [...sheets].sort((a, b) => b.updatedAt - a.updatedAt);

/** Changes one sheet and marks it changed now. */
function updateSheet(state: SheetsState, id: string, patch: Partial<Sheet>, now: number): SheetsState {
  return { ...state, sheets: state.sheets.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: now } : s)) };
}

/** Holds the rule that only the current sheet may be empty. */
function dropStrayEmpty(state: SheetsState): SheetsState {
  return { ...state, sheets: state.sheets.filter((s) => s.id === state.currentId || !isEmptySheet(s)) };
}

export const sameRows = (a: Row[], b: Row[]) =>
  a.length === b.length && a.every((row, i) => row.id === b[i].id && row.latex === b[i].latex && row.committed === b[i].committed);

/** The rows changed: keep them, and move the sheet to the top. */
export function setSheetRows(state: SheetsState, id: string, rows: Row[], now: number): SheetsState {
  const sheet = state.sheets.find((s) => s.id === id);
  if (!sheet || sameRows(sheet.rows, rows)) return state;
  return updateSheet(state, id, { rows }, now);
}

/** Drops the current sheet if it's empty and something else is about to be current. */
function leaveCurrent(state: SheetsState, nextId: string): Sheet[] {
  const cur = state.sheets.find((s) => s.id === state.currentId);
  return cur && cur.id !== nextId && isEmptySheet(cur)
    ? state.sheets.filter((s) => s.id !== cur.id)
    : state.sheets;
}

export function selectSheet(state: SheetsState, id: string): SheetsState {
  if (id === state.currentId || !state.sheets.some((s) => s.id === id)) return state;
  return { currentId: id, sheets: leaveCurrent(state, id) };
}

/** A new sheet, made current. On an untouched one already: stays there. */
export function addSheet(state: SheetsState, now: number, id?: string): SheetsState {
  if (isUntouched(currentSheet(state))) return state;
  const sheet = createSheet(now, id);
  return { currentId: sheet.id, sheets: [sheet, ...leaveCurrent(state, sheet.id)] };
}

/** A name cut to fit, never through the middle of an emoji: the database
 *  refuses half of one, and the whole push with it. */
export const clipName = (name: string, max = MAX_NAME) =>
  name.trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim();

/** An empty or blank name goes back to showing the first expression. */
export function renameSheet(state: SheetsState, id: string, name: string, now: number): SheetsState {
  const trimmed = clipName(name) || null;
  const sheet = state.sheets.find((s) => s.id === id);
  if (!sheet || sheet.name === trimmed) return state;
  return updateSheet(state, id, { name: trimmed }, now);
}

/** Deleting the current sheet moves to the most recently changed one, or to a new sheet. */
export function deleteSheet(state: SheetsState, id: string, now: number, newId?: string): SheetsState {
  if (!state.sheets.some((s) => s.id === id)) return state;
  const rest = state.sheets.filter((s) => s.id !== id);
  if (id !== state.currentId) return { ...state, sheets: rest };
  if (rest.length === 0) return initialSheets(now, newId);
  return { currentId: newestFirst(rest)[0].id, sheets: rest };
}

// ── The sidebar's list ───────────────────────────────────────────────────────

export type SheetGroup = { label: string; sheets: Sheet[] };

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Newest first, grouped by when each sheet last changed, in local time.
 *  An untouched sheet isn't listed. */
export function groupSheets(state: SheetsState, now: number): SheetGroup[] {
  const today = startOfDay(now);
  const bounds: [string, number][] = [
    ['Today', today],
    ['Yesterday', today - DAY],
    ['Previous 7 days', today - 7 * DAY],
    ['Previous 30 days', today - 30 * DAY],
    ['Older', -Infinity],
  ];
  const groups: SheetGroup[] = [];
  for (const sheet of newestFirst(state.sheets.filter((s) => !isUntouched(s)))) {
    const label = bounds.find(([, from]) => sheet.updatedAt >= from)![0];
    const last = groups[groups.length - 1];
    if (last?.label === label) last.sheets.push(sheet);
    else groups.push({ label, sheets: [sheet] });
  }
  return groups;
}

// ── Saving ───────────────────────────────────────────────────────────────────

export function serializeSheets(state: SheetsState): string {
  return JSON.stringify({ version: SHEETS_VERSION, currentId: state.currentId, sheets: state.sheets });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Reads a row, saved here or on the server: both change with upgradeLatex, so
 *  that alone never makes a sheet differ from the server's copy. */
export function parseRow(v: unknown): Row | null {
  if (!isObject(v) || typeof v.id !== 'number' || !Number.isFinite(v.id) || typeof v.latex !== 'string') return null;
  return { id: v.id, latex: upgradeLatex(v.latex), committed: v.committed === true };
}

export function parseSheet(v: unknown): Sheet | null {
  if (!isObject(v) || typeof v.id !== 'string' || !v.id || !Array.isArray(v.rows)) return null;
  const rows = v.rows.map(parseRow);
  if (rows.some((r) => r === null)) return null;
  const createdAt = typeof v.createdAt === 'number' ? v.createdAt : 0;
  const updatedAt = typeof v.updatedAt === 'number' ? v.updatedAt : createdAt;
  return {
    id: v.id,
    name: typeof v.name === 'string' && v.name.trim() ? v.name : null,
    rows: rows.length ? (rows as Row[]) : [makeRow()],
    createdAt,
    updatedAt,
  };
}

export type ParseResult =
  | { ok: true; state: SheetsState }
  /** Saved data that couldn't be read: the caller keeps a copy before starting over. */
  | { ok: false; error: string };

/** Reads what serializeSheets wrote. Nothing saved yet: a fresh state. A
 *  sheet that can't be read is dropped; a file that can't be read is an error. */
export function parseSheets(raw: string | null, now: number): ParseResult {
  if (raw === null) return { ok: true, state: initialSheets(now) };
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { ok: false, error: 'not JSON' }; }
  if (!isObject(data) || typeof data.version !== 'number') return { ok: false, error: 'no version' };
  if (data.version > SHEETS_VERSION) return { ok: false, error: `saved by a newer version (${data.version})` };
  if (!Array.isArray(data.sheets)) return { ok: false, error: 'no sheets' };

  const seen = new Set<string>();
  const sheets = data.sheets.map(parseSheet).filter((s): s is Sheet => {
    if (!s || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
  if (sheets.length === 0) return { ok: true, state: initialSheets(now) };
  const currentId = typeof data.currentId === 'string' && seen.has(data.currentId)
    ? data.currentId
    : newestFirst(sheets)[0].id;
  return { ok: true, state: dropStrayEmpty({ currentId, sheets }) };
}
