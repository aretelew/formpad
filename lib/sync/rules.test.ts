import { describe, expect, it } from 'vitest';
import type { Row } from '../evaluateRows';
import { isUuid, serializeSheets, type Sheet } from '../sheets';
import { contentOf, isDirty, isKept, isRejected, needsPush, newRecord, notSavedReason, sheetCount, unsavedCount, withContent, type Content, type Records, type SheetRecord } from './record';
import { joinRecords, merge3, type SyncContext } from './merge';
import { applyPushResults, clearRejections, reconcilePull, selectChanges, toChange, type PushResult, type ServerSheet } from './protocol';
import { migrateV1, parseRecord } from './saved';

const T = Date.UTC(2026, 11, 17, 15);
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (id: number, latex: string, committed = !!latex): Row => ({ id, latex, committed });
const sheet = (n: number, rows: Row[], updatedAt = T, name: string | null = null): Sheet =>
  ({ id: ID(n), name, rows, createdAt: T, updatedAt });
const content = (rows: Row[], over: Partial<Content> = {}): Content => ({ name: null, rows, deleted: false, updatedAt: T, ...over });
/** A record in step with the server at `seq`. */
const synced = (s: Sheet, seq: number): SheetRecord => ({ ...newRecord(s), baseSeq: seq });
/** ...then edited here. */
const edited = (record: SheetRecord, rows: Row[], updatedAt = T + 1000) =>
  withContent(record, { ...record.sheet, rows, updatedAt }, false);
const records = (...list: SheetRecord[]): Records => new Map(list.map((r) => [r.sheet.id, r]));
const serverRow = (s: Sheet, seq: number, over: Partial<ServerSheet> = {}): ServerSheet => ({
  id: s.id, name: s.name, rows: s.rows, seq, deleted_at: null, purged_at: null,
  client_created_at: new Date(s.createdAt).toISOString(), client_updated_at: new Date(s.updatedAt).toISOString(), ...over,
});
function context(): SyncContext {
  let ids = 900, rowIds = 9000;
  return { newId: () => ID(ids++), newRowId: () => rowIds++, now: T + 5000 };
}
const latex = (c: Content | null) => c?.rows.map((r) => r.latex);

describe('merge3', () => {
  const base = content([row(1, 'a'), row(2, 'b'), row(3, 'c')]);
  const merge = (local: Content, server: Content, b = base) => merge3(b, local, server, context().newRowId);

  it('takes a change made on either side', () => {
    const local = content([row(1, 'A'), row(2, 'b'), row(3, 'c')], { updatedAt: T + 1 });
    const server = content([row(1, 'a'), row(2, 'b'), row(3, 'C')], { updatedAt: T + 2 });
    const merged = merge(local, server);
    expect(latex(merged)).toEqual(['A', 'b', 'C']);
    expect(merged?.updatedAt).toBe(T + 2);
  });

  it('keeps rows added on both sides, each after the row it followed', () => {
    const local = content([row(1, 'a'), row(10, 'x'), row(2, 'b'), row(3, 'c'), row(11, 'y')]);
    const server = content([row(20, 'top'), row(1, 'a'), row(2, 'b'), row(21, 'mid'), row(3, 'c')]);
    expect(latex(merge(local, server))).toEqual(['top', 'a', 'x', 'b', 'mid', 'c', 'y']);
  });

  it('a row deleted on one side and edited on the other keeps the edit', () => {
    expect(latex(merge(content([row(1, 'a'), row(3, 'c')]), content([row(1, 'a'), row(2, 'B'), row(3, 'c')])))).toEqual(['a', 'B', 'c']);
    expect(latex(merge(content([row(1, 'a'), row(2, 'B'), row(3, 'c')]), content([row(1, 'a'), row(3, 'c')])))).toEqual(['a', 'B', 'c']);
  });

  it('a row deleted on one side and untouched on the other is deleted', () => {
    expect(latex(merge(content([row(1, 'a'), row(3, 'c')]), content([row(1, 'a'), row(2, 'b'), row(3, 'C')])))).toEqual(['a', 'C']);
    expect(latex(merge(content([row(1, 'A'), row(2, 'b'), row(3, 'c')]), content([row(1, 'a'), row(3, 'c')])))).toEqual(['A', 'c']);
  });

  it('the same row changed differently on both sides cannot be merged', () => {
    expect(merge(content([row(1, 'here'), row(2, 'b'), row(3, 'c')]), content([row(1, 'there'), row(2, 'b'), row(3, 'c')]))).toBeNull();
  });

  it('the same row changed the same way on both sides is one change', () => {
    const merged = merge(content([row(1, 'same', false), row(2, 'b'), row(3, 'c')]), content([row(1, 'same'), row(2, 'b'), row(3, 'c')]));
    expect(merged?.rows[0]).toEqual(row(1, 'same', true));
  });

  it('a new row with the same id and different text on both sides is two rows', () => {
    const merged = merge(content([...base.rows, row(7, 'mine')]), content([...base.rows, row(7, 'theirs')]));
    expect(merged?.rows.slice(3)).toEqual([row(7, 'theirs'), row(9000, 'mine')]);
  });

  it('one blank row left by ↵ on both sides is enough', () => {
    const merged = merge(content([row(1, 'A'), row(2, 'b'), row(3, 'c'), row(8, '')]), content([...base.rows, row(4, 'd'), row(9, '')]));
    expect(latex(merged)).toEqual(['A', 'b', 'c', 'd', '']);
  });

  it('the name is this device\'s if it was changed here', () => {
    const named = { ...base, name: 'Old' };
    expect(merge({ ...named, name: 'Mine' }, { ...named, name: 'Theirs' }, named)?.name).toBe('Mine');
    expect(merge(named, { ...named, name: 'Theirs' }, named)?.name).toBe('Theirs');
  });

  it('trashed here, edited on the server: the edit stays and the delete is dropped', () => {
    const server = content([row(1, 'a'), row(2, 'b'), row(3, 'C')], { updatedAt: T + 9 });
    expect(merge({ ...base, deleted: true }, server)).toBe(server);
  });

  it('trashed here, only renumbered on the server: still trashed', () => {
    expect(merge({ ...base, deleted: true }, base)?.deleted).toBe(true);
  });

  it('trashed on the server, edited here: restored with the edit', () => {
    const merged = merge(content([row(1, 'A'), row(2, 'b'), row(3, 'c')]), { ...base, deleted: true });
    expect(merged?.deleted).toBe(false);
    expect(latex(merged)).toEqual(['A', 'b', 'c']);
  });

  it('trashed on the server, untouched here: trashed', () => {
    const server = { ...base, deleted: true, updatedAt: T + 3 };
    expect(merge({ ...base, name: null }, server)).toBe(server);
  });

  it('restored here while the server still has it trashed: restored', () => {
    const trashed = { ...base, deleted: true };
    expect(merge({ ...base, deleted: false }, trashed, trashed)?.deleted).toBe(false);
  });

  it('gives back the server\'s copy when nothing of this device\'s is left to send', () => {
    const server = content([row(1, 'A'), row(2, 'b'), row(3, 'c')], { updatedAt: T + 7 });
    expect(merge(content([row(1, 'A'), row(2, 'b'), row(3, 'c')], { updatedAt: T + 1 }), server)).toBe(server);
  });
});

describe('records', () => {
  it('a new record is dirty; an empty one is not pushed or kept', () => {
    const empty = newRecord(sheet(1, [row(1, '')]));
    expect(isDirty(empty)).toBe(true);
    expect(needsPush(empty)).toBe(false);
    expect(isKept(empty)).toBe(false);
    const typed = newRecord(sheet(1, [row(1, '1+1')]));
    expect(needsPush(typed) && isKept(typed)).toBe(true);
  });

  it('an edit remembers the server\'s copy once; meeting it again is clean', () => {
    const clean = synced(sheet(1, [row(1, 'a')]), 5);
    expect(isDirty(clean)).toBe(false);
    const once = edited(clean, [row(1, 'ab')]);
    const twice = edited(once, [row(1, 'abc')], T + 2000);
    expect(twice.base).toEqual(contentOf(clean));
    expect(needsPush(twice)).toBe(true);
    // Deleting, then Undo.
    const trashed = withContent(clean, clean.sheet, true);
    expect(needsPush(trashed) && isKept(trashed)).toBe(true);
    expect(isDirty(withContent(trashed, trashed.sheet, false))).toBe(false);
  });

  it('deleting a sheet the server never had sends nothing', () => {
    const trashed = withContent(newRecord(sheet(1, [row(1, 'a')])), sheet(1, [row(1, 'a')]), true);
    expect(needsPush(trashed) || isKept(trashed)).toBe(false);
    // Unless a push that creates it may have arrived.
    expect(needsPush({ ...trashed, sent: [T] }) && isKept({ ...trashed, sent: [T] })).toBe(true);
  });

  it('a trashed sheet leaves storage once the server knows', () => {
    expect(isKept({ ...synced(sheet(1, [row(1, 'a')]), 5), deleted: true })).toBe(false);
  });

  it('a refused sheet waits until it changes', () => {
    const refused = { ...newRecord(sheet(1, [row(1, 'a')])), rejected: { error: 'sheet_limit_reached: …', updatedAt: T } };
    expect(isRejected(refused)).toBe(true);
    expect(needsPush(refused)).toBe(false);
    expect(notSavedReason(refused)).toMatch(/sheet limit/);
    expect(unsavedCount(records(refused))).toBe(1);
    expect(needsPush(edited(refused, [row(1, 'ab')]))).toBe(true);
    expect(needsPush(clearRejections(records(refused)).records.get(ID(1))!)).toBe(true);
  });

  it('a sheet over a limit is not sent, and says why', () => {
    const many = newRecord(sheet(1, Array.from({ length: 501 }, (_, i) => row(i, 'x'))));
    const long = newRecord(sheet(2, [row(1, 'x'.repeat(4001))]));
    expect(needsPush(many) || needsPush(long)).toBe(false);
    expect(notSavedReason(many)).toMatch(/500 rows/);
    expect(notSavedReason(long)).toMatch(/4,000 characters/);
    expect(notSavedReason(newRecord(sheet(3, [row(1, 'x')])))).toBeNull();
  });

  it('counts the sheets worth adding to an account', () => {
    const trashed = { ...newRecord(sheet(3, [row(1, 'x')])), deleted: true };
    expect(sheetCount(records(newRecord(sheet(1, [row(1, '')])), newRecord(sheet(2, [row(1, 'x')])), trashed))).toBe(1);
  });

  it('round-trips through JSON; unreadable records are refused', () => {
    const record = edited(synced(sheet(1, [row(1, 'a')], T, 'Named'), 5), [row(1, 'ab')]);
    expect(parseRecord(JSON.parse(JSON.stringify(record)))).toEqual(record);
    expect(parseRecord({ sheet: { id: 'not-a-uuid', rows: [] } })).toBeNull();
    expect(parseRecord({ sheet: { id: ID(1), rows: 'x' } })).toBeNull();
    expect(parseRecord(null)).toBeNull();
  });
});

describe('selectChanges', () => {
  it('sends dirty sheets, most recently changed first, with ISO times', () => {
    const all = records(
      newRecord(sheet(1, [row(1, 'old')], T - 5000)),
      synced(sheet(2, [row(1, 'clean')]), 3),
      edited(synced(sheet(3, [row(1, 'x')], T - 9000), 4), [row(1, 'xy')], T + 60_000),
      newRecord(sheet(4, [row(1, '')])),
      withContent(synced(sheet(5, [row(1, 'bye')], T - 1), 6), sheet(5, [row(1, 'bye')], T - 1), true),
    );
    const changes = selectChanges(all);
    expect(changes.map((c) => [c.id, c.base_seq, c.deleted])).toEqual([[ID(3), 4, false], [ID(5), 6, true], [ID(1), null, false]]);
    expect(changes[0].client_updated_at).toBe(new Date(T + 60_000).toISOString());
    expect(changes[2].client_created_at).toBe(new Date(T).toISOString());
  });
});

describe('applyPushResults', () => {
  const answer = (status: string, s: ServerSheet | null, error: string | null = null): PushResult =>
    ({ sheet_id: s?.id ?? ID(1), status, error, sheet: s });
  const apply = (all: Records, ...results: PushResult[]) =>
    applyPushResults(all, [...all.values()].map(toChange), results, context());

  it('applied and unchanged: in step with the server, clean', () => {
    for (const status of ['applied', 'unchanged']) {
      const record = newRecord(sheet(1, [row(1, 'a')]));
      const after = apply(records(record), answer(status, serverRow(record.sheet, 7))).records.get(ID(1))!;
      expect(after).toMatchObject({ baseSeq: 7, base: null, sent: [] });
      expect(isDirty(after)).toBe(false);
    }
  });

  it('an edit made while the push was away stays dirty, against what was sent', () => {
    const sentSheet = sheet(1, [row(1, 'a')]);
    const now = edited(newRecord(sentSheet), [row(1, 'ab')]);
    const after = applyPushResults(records(now), [toChange(newRecord(sentSheet))], [answer('applied', serverRow(sentSheet, 7))], context()).records.get(ID(1))!;
    expect(after.baseSeq).toBe(7);
    expect(latex(after.base)).toEqual(['a']);
    expect(needsPush(after)).toBe(true);
  });

  it('a late answer does not move a record back', () => {
    const record = synced(sheet(1, [row(1, 'a')]), 9);
    expect(apply(records(record), answer('applied', serverRow(record.sheet, 7))).records.get(ID(1))).toBe(record);
  });

  it('conflict that merges: both edits, the server\'s seq, still to push', () => {
    const local = edited(synced(sheet(1, [row(1, 'a'), row(2, 'b')]), 5), [row(1, 'A'), row(2, 'b')]);
    const theirs = serverRow(sheet(1, [row(1, 'a'), row(2, 'B')], T + 500), 8);
    const out = apply(records(local), answer('conflict', theirs));
    const after = out.records.get(ID(1))!;
    expect(after.sheet.rows.map((r) => r.latex)).toEqual(['A', 'B']);
    expect(after.baseSeq).toBe(8);
    expect(needsPush(after)).toBe(true);
    expect(out.copies).toEqual([]);
  });

  it('conflict that cannot merge: the server keeps the id, this device\'s version becomes a copy', () => {
    const local = edited(synced(sheet(1, [row(1, 'x^2')]), 5), [row(1, 'x^2+1')]);
    const theirs = serverRow(sheet(1, [row(1, 'x^2-1')], T + 500), 8);
    const out = apply(records(local), answer('conflict', theirs));
    expect(out.records.get(ID(1))).toMatchObject({ baseSeq: 8, base: null, sheet: { rows: [row(1, 'x^2-1')] } });
    const copy = out.records.get(ID(900))!;
    expect(copy.sheet.name).toBe('x^2+1 (conflict copy)');
    expect(copy.sheet.rows).toEqual([row(1, 'x^2+1')]);
    expect(copy.baseSeq).toBeNull();
    expect(out.copies).toEqual([ID(900)]);
    expect(out.moved).toEqual([[ID(1), ID(900)]]);
  });

  it('a copy\'s name fits the limit', () => {
    const local = edited(synced(sheet(1, [row(1, 'a')], T, 'n'.repeat(120)), 5), [row(1, 'b')]);
    const out = apply(records(local), answer('conflict', serverRow(sheet(1, [row(1, 'c')], T, 'n'.repeat(120)), 8)));
    const name = out.records.get(ID(900))!.sheet.name!;
    expect(name).toHaveLength(120);
    expect(name.endsWith(' (conflict copy)')).toBe(true);
  });

  it('conflict on a create: an earlier push arrived, so what the server has is the base', () => {
    const local = { ...newRecord(sheet(1, [row(1, 'ab')], T + 1000)), sent: [T] };
    const out = apply(records(local), answer('conflict', serverRow(sheet(1, [row(1, 'a')]), 3)));
    const after = out.records.get(ID(1))!;
    expect(after.sheet.rows).toEqual([row(1, 'ab')]);
    expect(after.baseSeq).toBe(3);
    expect(out.copies).toEqual([]);
  });

  it('conflict on a create that another device has changed since: nothing to go on, so every row of both is kept', () => {
    const local = { ...newRecord(sheet(1, [row(1, 'ab'), row(3, 'mine')], T + 1000)), sent: [T] };
    const out = apply(records(local), answer('conflict', serverRow(sheet(1, [row(1, 'a'), row(2, 'theirs')], T + 77), 3)));
    expect(out.records.get(ID(1))!.sheet.rows).toEqual([row(1, 'a'), row(9000, 'ab'), row(3, 'mine'), row(2, 'theirs')]);
    expect(out.copies).toEqual([]);
  });

  it('conflict with a sheet deleted for good: edits become a copy, a delete is done', () => {
    const gone = serverRow(sheet(1, []), 9, { name: null, rows: [], deleted_at: 'x', purged_at: new Date(T).toISOString() });
    const editedHere = edited(synced(sheet(1, [row(1, 'a')]), 5), [row(1, 'ab')]);
    const out = apply(records(editedHere), answer('conflict', gone));
    expect([...out.records.keys()]).toEqual([ID(900)]);
    expect(out.records.get(ID(900))!.sheet.rows).toEqual([row(1, 'ab')]);
    const trashedHere = withContent(synced(sheet(1, [row(1, 'a')]), 5), sheet(1, [row(1, 'a')]), true);
    expect(apply(records(trashedHere), answer('conflict', gone)).records.size).toBe(0);
  });

  it('missing: created again, or dropped if it was being deleted', () => {
    const local = edited(synced(sheet(1, [row(1, 'a')]), 5), [row(1, 'ab')]);
    const after = apply(records(local), answer('missing', null)).records.get(ID(1))!;
    expect(after).toMatchObject({ baseSeq: null, base: null, sent: [] });
    expect(needsPush(after)).toBe(true);
    const trashed = withContent(synced(sheet(1, [row(1, 'a')]), 5), sheet(1, [row(1, 'a')]), true);
    expect(apply(records(trashed), answer('missing', null)).records.size).toBe(0);
  });

  it('id_taken: a new id, and whoever shows it follows', () => {
    const local = { ...newRecord(sheet(1, [row(1, 'a')])), sent: [T] };
    const out = apply(records(local), answer('id_taken', null));
    expect([...out.records.keys()]).toEqual([ID(900)]);
    expect(out.records.get(ID(900))).toMatchObject({ sheet: { id: ID(900), rows: [row(1, 'a')] }, sent: [] });
    expect(out.moved).toEqual([[ID(1), ID(900)]]);
  });

  it('rejected: kept and marked, for the version that was sent', () => {
    const local = newRecord(sheet(1, [row(1, 'a')]));
    const after = apply(records(local), answer('rejected', null, 'sheet_limit_reached: the free plan allows 100 sheets')).records.get(ID(1))!;
    expect(isRejected(after)).toBe(true);
    expect(after.sent).toEqual([]);
    expect(after.sheet).toBe(local.sheet);
  });

  it('an answer it does not know is treated as a refusal, not retried forever', () => {
    const local = newRecord(sheet(1, [row(1, 'a')]));
    expect(needsPush(apply(records(local), answer('something_new', null)).records.get(ID(1))!)).toBe(false);
  });

  it('ignores an answer for a sheet no longer here', () => {
    expect(apply(records(), answer('applied', serverRow(sheet(1, []), 4))).records.size).toBe(0);
  });
});

describe('reconcilePull', () => {
  const pull = (all: Records, ...rows: ServerSheet[]) => reconcilePull(all, rows, context());

  it('adds sheets new to this device, but not the trash or tombstones', () => {
    const out = pull(records(),
      serverRow(sheet(1, [row(1, 'a')], T - 50, 'Named'), 2),
      serverRow(sheet(2, [row(1, 'b')]), 3, { deleted_at: new Date(T).toISOString() }),
      serverRow(sheet(3, []), 4, { deleted_at: 'x', purged_at: 'x' }));
    expect([...out.records.keys()]).toEqual([ID(1)]);
    expect(out.records.get(ID(1))).toEqual({ ...synced(sheet(1, [row(1, 'a')], T - 50, 'Named'), 2) });
  });

  it('replaces a clean sheet with the server\'s', () => {
    const out = pull(records(synced(sheet(1, [row(1, 'a')]), 2)), serverRow(sheet(1, [row(1, 'b')], T + 9, 'New'), 6));
    expect(out.records.get(ID(1))).toMatchObject({ baseSeq: 6, base: null, sheet: { name: 'New', rows: [row(1, 'b')], updatedAt: T + 9 } });
  });

  it('skips its own push coming back', () => {
    const record = edited(synced(sheet(1, [row(1, 'a')]), 6), [row(1, 'ab')]);
    expect(pull(records(record), serverRow(sheet(1, [row(1, 'a')]), 6)).records.get(ID(1))).toBe(record);
  });

  it('merges a sheet with unsent edits right away', () => {
    const local = edited(synced(sheet(1, [row(1, 'a'), row(2, 'b')]), 2), [row(1, 'a'), row(2, 'b'), row(3, 'mine')]);
    const out = pull(records(local), serverRow(sheet(1, [row(1, 'A'), row(2, 'b')], T + 1), 6));
    const after = out.records.get(ID(1))!;
    expect(after.sheet.rows.map((r) => r.latex)).toEqual(['A', 'b', 'mine']);
    expect(after.baseSeq).toBe(6);
    expect(needsPush(after)).toBe(true);
  });

  it('a clean sheet trashed or deleted for good elsewhere goes', () => {
    const clean = synced(sheet(1, [row(1, 'a')]), 2);
    const trashed = pull(records(clean), serverRow(clean.sheet, 6, { deleted_at: new Date(T).toISOString() })).records.get(ID(1))!;
    expect(trashed.deleted).toBe(true);
    expect(isKept(trashed)).toBe(false);
    expect(pull(records(clean), serverRow(sheet(1, []), 6, { deleted_at: 'x', purged_at: 'x' })).records.size).toBe(0);
  });

  it('a sheet restored elsewhere comes back', () => {
    const trashed = { ...synced(sheet(1, [row(1, 'a')]), 2), deleted: true };
    expect(pull(records(trashed), serverRow(trashed.sheet, 6)).records.get(ID(1))!.deleted).toBe(false);
  });

  it('drops rows it cannot read rather than the sheet', () => {
    const out = pull(records(), { ...serverRow(sheet(1, []), 2), rows: [row(1, 'ok'), { id: 'bad' }, 7] });
    expect(out.records.get(ID(1))!.sheet.rows).toEqual([row(1, 'ok')]);
  });
});

describe('joinRecords', () => {
  const clean = synced(sheet(1, [row(1, 'a'), row(2, 'b')]), 5);

  it('typing here survives the leader recording a push of what was typed before', () => {
    const saved = edited(clean, [row(1, 'A'), row(2, 'b')]);
    const mine = edited(saved, [row(1, 'AB'), row(2, 'b')], T + 2000);
    // The leader pushed the first edit and is in step with the server at seq 8.
    const leader = synced(saved.sheet, 8);
    const { record, copy } = joinRecords(saved, mine, leader, context());
    expect(copy).toBeNull();
    expect(record).toMatchObject({ baseSeq: 8, sheet: { rows: [row(1, 'AB'), row(2, 'b')], updatedAt: T + 2000 } });
    expect(latex(record!.base)).toEqual(['A', 'b']);
  });

  it('the leader recording a push keeps what another tab typed meanwhile', () => {
    const saved = edited(clean, [row(1, 'A'), row(2, 'b')]);
    const leader = synced(saved.sheet, 8);
    const typed = edited(saved, [row(1, 'AB'), row(2, 'b')], T + 2000);
    const { record, copy } = joinRecords(saved, leader, typed, context());
    expect(copy).toBeNull();
    expect(record).toMatchObject({ baseSeq: 8, sheet: { rows: [row(1, 'AB'), row(2, 'b')] } });
    expect(latex(record!.base)).toEqual(['A', 'b']);
  });

  it('typing here is merged with a pull the leader applied meanwhile', () => {
    const mine = edited(clean, [row(1, 'mine'), row(2, 'b')]);
    const leader = synced({ ...clean.sheet, rows: [row(1, 'a'), row(2, 'theirs')], updatedAt: T + 500 }, 9);
    const { record } = joinRecords(clean, mine, leader, context());
    expect(record!.sheet.rows.map((r) => r.latex)).toEqual(['mine', 'theirs']);
    expect(record!.baseSeq).toBe(9);
    expect(latex(record!.base)).toEqual(['a', 'theirs']);
    expect(needsPush(record!)).toBe(true);
  });

  it('typing here on a row another tab or the server also changed: theirs keeps the id, mine is a copy', () => {
    const mine = edited(clean, [row(1, 'mine'), row(2, 'b')]);
    const theirs = synced({ ...clean.sheet, rows: [row(1, 'theirs'), row(2, 'b')], updatedAt: T + 500 }, 9);
    const { record, copy } = joinRecords(clean, mine, theirs, context());
    expect(record).toBe(theirs);
    expect(copy!.sheet).toMatchObject({ name: 'mine (conflict copy)', rows: [row(1, 'mine'), row(2, 'b')] });
  });

  it('typing here on what turns out to be the same as theirs is clean', () => {
    const mine = edited(clean, [row(1, 'A'), row(2, 'b')]);
    const theirs = synced(mine.sheet, 9);
    expect(isDirty(joinRecords(clean, mine, theirs, context()).record!)).toBe(false);
  });

  it('with nothing saved from here to compare, the one behind is rebased onto what the other knows of the server', () => {
    const mine = { ...newRecord(sheet(1, [row(1, 'ab')], T + 1000)), sent: [T] };
    const theirs = synced(sheet(1, [row(1, 'a')]), 4);
    for (const joined of [joinRecords(null, mine, theirs, context()), joinRecords(null, theirs, mine, context())]) {
      expect(joined.record).toMatchObject({ baseSeq: 4, sheet: { rows: [row(1, 'ab')] }, base: { rows: [row(1, 'a')] } });
    }
  });

  it('with nothing to compare, edits on both are merged, or kept as a copy', () => {
    const server = synced(sheet(1, [row(1, 'a'), row(2, 'b')]), 9);
    const ahead = edited(server, [row(1, 'A'), row(2, 'b')]);
    const behind = edited(clean, [row(1, 'a'), row(2, 'B')]);
    expect(joinRecords(null, ahead, behind, context()).record).toMatchObject({ baseSeq: 9, sheet: { rows: [row(1, 'A'), row(2, 'B')] } });
    const clash = edited(clean, [row(1, 'other'), row(2, 'b')]);
    const { record, copy } = joinRecords(null, ahead, clash, context());
    expect(record).toBe(ahead);
    expect(copy!.sheet.rows).toEqual([row(1, 'other'), row(2, 'b')]);
  });
});

describe('migrateV1', () => {
  it('keeps every sheet; ids that are not UUIDs get one, the same every time', () => {
    const old = { ...sheet(0, [row(1, 'old id')]), id: 'lq3x9z-abc12345' };
    const raw = serializeSheets({ currentId: old.id, sheets: [sheet(1, [row(1, 'a')], T, 'Named'), old, sheet(2, [row(1, '')])] });
    const first = migrateV1(raw), second = migrateV1(raw);
    if (!first.ok || !second.ok) throw new Error('unreadable');
    expect(first).toEqual(second);
    expect(first.records.map((r) => r.sheet.rows[0].latex)).toEqual(['a', 'old id']);
    expect(first.records[0].sheet).toEqual(sheet(1, [row(1, 'a')], T, 'Named'));
    const newId = first.records[1].sheet.id;
    expect(isUuid(newId)).toBe(true);
    expect(first.currentId).toBe(newId);
    expect(first.records.every((r) => r.baseSeq === null && r.sent.length === 0 && !r.deleted)).toBe(true);
  });

  it('nothing saved: nothing; unreadable: an error', () => {
    expect(migrateV1(null)).toEqual({ ok: true, records: [], currentId: null });
    expect(migrateV1('{broken').ok).toBe(false);
  });

  it('gives different old ids different UUIDs', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...sheet(i, [row(1, 'x')]), id: `old-${i}` }));
    const result = migrateV1(serializeSheets({ currentId: 'old-0', sheets: many }));
    expect(result.ok && new Set(result.records.map((r) => r.sheet.id)).size).toBe(200);
  });
});
