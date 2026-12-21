// Reading records back from storage, and the sheets saved before there were
// records (lib/sheetStorage.ts does the storing).

import { isEmptySheet, isUuid, parseRow, parseSheet, parseSheets, uuidFromBytes } from '../sheets';
import type { Row } from '../evaluateRows';
import { newRecord, type Content, type SheetRecord } from './record';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function parseContent(v: unknown): Content | null {
  if (!isObject(v) || !Array.isArray(v.rows) || typeof v.updatedAt !== 'number') return null;
  const rows = v.rows.map(parseRow);
  if (rows.some((r) => r === null)) return null;
  return { name: typeof v.name === 'string' ? v.name : null, rows: rows as Row[], deleted: v.deleted === true, updatedAt: v.updatedAt };
}

/** Reads a record as JSON.stringify wrote it; null if it can't be read. */
export function parseRecord(v: unknown): SheetRecord | null {
  if (!isObject(v) || !isObject(v.sheet)) return null;
  const sheet = parseSheet(v.sheet);
  if (!sheet || !isUuid(sheet.id)) return null;
  const baseSeq = typeof v.baseSeq === 'number' ? v.baseSeq : null;
  const rejected = isObject(v.rejected) && typeof v.rejected.error === 'string' && typeof v.rejected.updatedAt === 'number'
    ? { error: v.rejected.error, updatedAt: v.rejected.updatedAt } : null;
  return {
    sheet, deleted: v.deleted === true, baseSeq,
    base: baseSeq === null ? null : parseContent(v.base),
    sent: baseSeq === null && Array.isArray(v.sent) ? v.sent.filter((t): t is number => typeof t === 'number') : [],
    rejected,
  };
}

/** A UUID made from `text`, the same every time: two tabs migrating the same
 *  saved sheets must give a sheet the same new id. */
function uuidFromText(text: string): string {
  const bytes: number[] = [];
  for (let seed = 0; seed < 4; seed++) {
    let h = 0x811c9dc5 ^ (seed * 0x9e3779b9);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
    bytes.push(h & 0xff, (h >>> 8) & 0xff, (h >>> 16) & 0xff, (h >>> 24) & 0xff);
  }
  return uuidFromBytes(bytes);
}

export type Migrated =
  | { ok: true; records: SheetRecord[]; currentId: string | null }
  | { ok: false; error: string };

/** The sheets saved before sync (one JSON blob, lib/sheets.ts parseSheets) as
 *  records. Every sheet is kept; an id that isn't a UUID gets one. */
export function migrateV1(raw: string | null): Migrated {
  if (raw === null) return { ok: true, records: [], currentId: null };
  const parsed = parseSheets(raw, 0);
  if (!parsed.ok) return parsed;
  const idOf = (id: string) => (isUuid(id) ? id : uuidFromText(id));
  const records = parsed.state.sheets.filter((s) => !isEmptySheet(s)).map((s) => newRecord({ ...s, id: idOf(s.id) }));
  const current = idOf(parsed.state.currentId);
  return { ok: true, records, currentId: records.some((r) => r.sheet.id === current) ? current : null };
}
