// Sheets: the user's saved calculator pages, listed in the sidebar.
//
// Pure functions over an immutable SheetsState, so every rule here is tested
// without a browser. lib/sheetStore.ts keeps the live state and saves it.
//
// Rules:
// - There is always a current sheet, and it is always in the list.
// - At most one sheet is empty: the blank draft. It stays in the list when
//   you leave it, and "New sheet" goes back to it (moved to the top) instead
//   of making another, so the list never fills with blank "Untitled" sheets.
//   Reading saved sheets or another tab's keeps just one empty sheet: the
//   current one if it's empty, else the newest.
// - A sheet's name is null until the user renames it; the sidebar then shows
//   its first expression instead.

import { makeRow, type Row } from './evaluateRows';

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

/** Sheet ids: random, so two tabs never make the same one. */
export function makeSheetId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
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

/** Holds the rule that at most one sheet is empty: keeps the current one if
 *  it's empty, else the most recently changed empty one. Nothing to drop:
 *  the same state. */
function keepOneEmpty(state: SheetsState): SheetsState {
  const cur = currentSheet(state);
  const keep = isEmptySheet(cur) ? cur : newestFirst(state.sheets).find(isEmptySheet);
  const sheets = state.sheets.filter((s) => !isEmptySheet(s) || s === keep);
  return sheets.length === state.sheets.length ? state : { ...state, sheets };
}

/** Changes one sheet and marks it changed now. Every edit comes through
 *  here, so a sheet that the edit left empty (cleared, or renamed back to
 *  nothing) becomes the one blank draft. */
function updateSheet(state: SheetsState, id: string, patch: Partial<Sheet>, now: number): SheetsState {
  return keepOneEmpty({ ...state, sheets: state.sheets.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: now } : s)) });
}

const sameRows = (a: Row[], b: Row[]) =>
  a.length === b.length && a.every((row, i) => row.id === b[i].id && row.latex === b[i].latex && row.committed === b[i].committed);

/** The rows changed: keep them, and move the sheet to the top. */
export function setSheetRows(state: SheetsState, id: string, rows: Row[], now: number): SheetsState {
  const sheet = state.sheets.find((s) => s.id === id);
  if (!sheet || sameRows(sheet.rows, rows)) return state;
  return updateSheet(state, id, { rows }, now);
}

/** Switches sheets. The one left behind stays, even when it's empty. */
export function selectSheet(state: SheetsState, id: string): SheetsState {
  if (id === state.currentId || !state.sheets.some((s) => s.id === id)) return state;
  return { ...state, currentId: id };
}

/** Opens the blank draft, moved to the top, or makes one if there isn't one.
 *  On the draft already: stays there. */
export function addSheet(state: SheetsState, now: number, id?: string): SheetsState {
  const draft = state.sheets.find(isEmptySheet);
  if (!draft) {
    const sheet = createSheet(now, id);
    return { currentId: sheet.id, sheets: [sheet, ...state.sheets] };
  }
  return draft.id === state.currentId ? state : { ...updateSheet(state, draft.id, {}, now), currentId: draft.id };
}

/** An empty or blank name goes back to showing the first expression. */
export function renameSheet(state: SheetsState, id: string, name: string, now: number): SheetsState {
  const trimmed = name.trim().slice(0, 120) || null;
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
 *  The current sheet is listed even while it's empty. */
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
  for (const sheet of newestFirst(state.sheets)) {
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

function parseRow(v: unknown): Row | null {
  if (!isObject(v) || typeof v.id !== 'number' || !Number.isFinite(v.id) || typeof v.latex !== 'string') return null;
  return { id: v.id, latex: v.latex, committed: v.committed === true };
}

function parseSheet(v: unknown): Sheet | null {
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
  return { ok: true, state: keepOneEmpty({ currentId, sheets }) };
}

/** Another tab saved: take its sheets, but keep this tab's current sheet as
 *  this tab has it, so typing here is never overwritten from elsewhere. */
export function mergeFromOtherTab(mine: SheetsState, theirs: SheetsState): SheetsState {
  const others = theirs.sheets.filter((s) => s.id !== mine.currentId);
  return keepOneEmpty({ currentId: mine.currentId, sheets: [currentSheet(mine), ...others] });
}
