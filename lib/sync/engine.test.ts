import { describe, expect, it } from 'vitest';
import type { Row } from '../evaluateRows';
import { createFakeServer, createMemoryStorage, createTabs, type FakeServer } from './fakeServer';
import {
  addSheet, currentSheet, deleteSheet, groupSheets, renameSheet, selectSheet, setSheetRows, sheetPreview,
  uuidFromBytes, type Sheet,
} from '../sheets';
import { createSheetStore, type SheetStore } from '../sheetStore';
import type { KeyValueStorage } from '../sheetStorage';
import { isDirty, isRejected, needsPush, notSavedReason, unsavedCount } from './record';
import type { Change } from './protocol';
import { createSyncEngine, PULL_LIMIT, SyncError, type SyncEngine, type SyncPhase, type SyncTransport } from './engine';

const T = Date.UTC(2026, 11, 17, 15);
const USER = 'user-1';

/** A seeded random number generator (mulberry32): the same run every time. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a test can do to a client's requests. */
type Net = {
  /** 'lost': the request never arrives. 'unanswered': it arrives, the answer doesn't. 'twice': it arrives twice. */
  next: ('ok' | 'lost' | 'unanswered' | 'twice' | 'auth')[];
  pushes: Change[][];
  pulls: number[];
  /** When set, a push waits here after the server has answered. */
  hold: Promise<void> | null;
};

function flaky(inner: SyncTransport, net: Net): SyncTransport {
  async function call<R>(run: () => Promise<R>): Promise<R> {
    const fate = net.next.shift() ?? 'ok';
    if (fate === 'auth') throw new SyncError('auth', 'JWT expired');
    if (fate === 'lost') throw new SyncError('offline', 'Failed to fetch');
    if (fate === 'twice') await run();
    const answer = await run();
    if (fate === 'unanswered') throw new SyncError('offline', 'Failed to fetch');
    return answer;
  }
  return {
    pull: (since, limit) => { net.pulls.push(since); return call(() => inner.pull(since, limit)); },
    push: async (changes) => {
      net.pushes.push(changes);
      const answer = await call(() => inner.push(changes));
      if (net.hold) await net.hold;
      return answer;
    },
  };
}

type Client = {
  store: SheetStore; engine: SyncEngine; net: Net; storage: KeyValueStorage;
  phases: SyncPhase[]; copies: string[]; timers: { run: () => void; ms: number }[]; newId: () => string;
  sync(): Promise<void>;
  /** The sheet's rows as text, by its first row's text or its name. */
  rows(title: string): string[] | undefined;
  titles(): string[];
};

let clock = T;
let made = 0;

function client(server: FakeServer, { user = USER, storage = createMemoryStorage() as KeyValueStorage, random = () => 0.5, start = true, lock, transport }: {
  user?: string; storage?: KeyValueStorage; random?: () => number; start?: boolean;
  lock?: (name: string, held: () => Promise<void>) => void;
  transport?: SyncTransport;
} = {}): Client {
  const rng = seeded(1000 + made++);
  const newId = () => uuidFromBytes(Array.from({ length: 16 }, () => Math.floor(rng() * 256)));
  let rowIds = made * 1_000_000;
  const newRowId = () => rowIds++;
  const store = createSheetStore({ storage, now: () => clock, newId, newRowId, onError: () => {} });
  const net: Net = { next: [], pushes: [], pulls: [], hold: null };
  const phases: SyncPhase[] = [];
  const copies: string[] = [];
  const timers: Client['timers'] = [];
  const engine = createSyncEngine({
    store, transport: flaky(transport ?? server.as(user), net), newId, newRowId, random,
    now: () => clock,
    lock: lock ?? ((_name, held) => { void held(); }),
    // Collected, not run: a test runs rounds itself.
    setTimer: (run, ms) => { timers.push({ run, ms }); return timers.length as unknown as ReturnType<typeof setTimeout>; },
    clearTimer: () => { timers.length = 0; },
    onPhase: (p) => phases.push(p),
    onCopies: (ids) => copies.push(...ids),
    log: () => {},
  });
  if (start) {
    if (store.owner() === null) store.adopt(user);
    engine.start(user);
  }
  const title = (s: Sheet) => s.name ?? sheetPreview(s) ?? '';
  return {
    store, engine, net, storage, phases, copies, timers, newId,
    sync: () => engine.flush(),
    rows: (t) => store.get().sheets.find((s) => title(s) === t)?.rows.map((r) => r.latex),
    titles: () => groupSheets(store.get(), clock + 1).flatMap((g) => g.sheets.map(title)).sort(),
  };
}

const row = (id: number, latex: string): Row => ({ id, latex, committed: !!latex });
/** Makes a sheet with these rows and shows it. */
function write(c: Client, ...rows: Row[]): string {
  clock += 1000;
  c.store.update((s, now) => addSheet(s, now, c.newId()));
  const id = c.store.get().currentId;
  c.store.update((s, now) => setSheetRows(s, id, rows, now));
  return id;
}
function edit(c: Client, id: string, ...rows: Row[]) {
  clock += 1000;
  c.store.update((s, now) => setSheetRows(s, id, rows, now));
}
const remove = (c: Client, id: string) => c.store.update((s, now) => deleteSheet(s, id, now, c.newId()));
const record = (c: Client, id: string) => c.store.records().get(id)!;
const live = (server: FakeServer, user = USER) => server.sheets(user).filter((s) => !s.deleted_at && !s.purged_at);

describe('a sync round', () => {
  it('pushes what was written here and pulls it on another device', async () => {
    const server = createFakeServer();
    const a = client(server), b = client(server);
    await a.sync();
    const id = write(a, row(1, 'x^2'), row(2, ''));
    await a.sync();
    expect(isDirty(record(a, id))).toBe(false);
    await b.sync();
    expect(b.rows('x^2')).toEqual(['x^2', '']);
    expect(record(b, id).sheet).toEqual(record(a, id).sheet);
    expect(a.phases.at(-1)).toBe('idle');
  });

  it('does not push a sheet nobody typed in', async () => {
    const server = createFakeServer();
    const a = client(server);
    a.store.update((s, now) => addSheet(s, now));
    await a.sync();
    expect(a.net.pushes).toEqual([]);
    expect(server.sheets(USER)).toEqual([]);
  });

  it('a lost answer: the retry finds the server already has it', async () => {
    const server = createFakeServer();
    const a = client(server);
    await a.sync();
    const id = write(a, row(1, 'a'));
    a.net.next = ['unanswered'];
    await a.sync();
    expect(a.phases.at(-1)).toBe('offline');
    expect(record(a, id)).toMatchObject({ baseSeq: null, sent: [record(a, id).sheet.updatedAt] });
    const seq = server.seq();
    await a.sync();
    expect(server.seq()).toBe(seq);
    expect(server.sheets(USER)).toHaveLength(1);
    expect(record(a, id)).toMatchObject({ baseSeq: seq, base: null });
  });

  it('a request sent twice writes once', async () => {
    const server = createFakeServer();
    const a = client(server);
    const id = write(a, row(1, 'a'));
    a.net.next = ['twice'];
    await a.sync();
    expect(server.seq()).toBe(1);
    expect(isDirty(record(a, id))).toBe(false);
  });

  it('an edit made while the push is away is kept and sent next', async () => {
    const server = createFakeServer();
    const a = client(server);
    await a.sync();
    const id = write(a, row(1, 'a'));
    let letGo = () => {};
    a.net.hold = new Promise<void>((resolve) => { letGo = resolve; });
    const round = a.sync();
    await Promise.resolve();
    edit(a, id, row(1, 'ab'));
    a.net.hold = null;
    letGo();
    await round;
    expect(record(a, id).sheet.rows).toEqual([row(1, 'ab')]);
    expect(needsPush(record(a, id))).toBe(true);
    expect(record(a, id).base?.rows).toEqual([row(1, 'a')]);
    // The round's end asks for another, as any change does.
    expect(a.timers.at(-1)?.ms).toBe(2000);
    await a.sync();
    expect(isDirty(record(a, id))).toBe(false);
    expect(live(server)[0].rows).toEqual([row(1, 'ab')]);
  });

  it('pulls page after page, also when the last page is exactly full', async () => {
    for (const count of [PULL_LIMIT, PULL_LIMIT + 1]) {
      const server = createFakeServer({ maxSheets: 1000 });
      const transport = server.as(USER);
      for (let i = 0; i < count; i += 50) {
        await transport.push(Array.from({ length: Math.min(50, count - i) }, (_, j): Change => ({
          id: uuidFromBytes([i + j, (i + j) >> 8, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), base_seq: null, name: null,
          rows: [row(1, `s${i + j}`)], client_created_at: new Date(T).toISOString(), client_updated_at: new Date(T).toISOString(), deleted: false,
        })));
      }
      // Not the leader, so the only round is the one asked for.
      const a = client(server, { lock: () => {} });
      await a.sync();
      expect(a.titles()).toHaveLength(count);
      expect(a.net.pulls).toEqual([0, PULL_LIMIT]);
      expect(a.store.cursor()).toBe(count);
    }
  });

  it('pushes 50 at a time, most recently changed first', async () => {
    const server = createFakeServer({ maxSheets: 1000 });
    const a = client(server);
    for (let i = 0; i < 120; i++) write(a, row(1, `s${i}`));
    await a.sync();
    expect(a.net.pushes.map((p) => p.length)).toEqual([50, 50, 20]);
    expect(a.net.pushes[0][0].rows[0].latex).toBe('s119');
    expect(live(server)).toHaveLength(120);
    expect(unsavedCount(a.store.records())).toBe(0);
  });

  it('the cursor moves only when a pull succeeds', async () => {
    const server = createFakeServer();
    const a = client(server);
    write(a, row(1, 'a'));
    a.net.next = ['ok', 'lost'];
    await a.sync();
    expect(server.seq()).toBe(1);
    expect(a.store.cursor()).toBe(0);
    await a.sync();
    expect(a.store.cursor()).toBe(1);
  });
});

describe('two devices', () => {
  async function both(server: FakeServer, ...rows: Row[]) {
    const a = client(server), b = client(server);
    const id = write(a, ...rows);
    await a.sync(); await b.sync();
    b.store.update((s) => selectSheet(s, id));
    return { a, b, id };
  }
  async function settle(...clients: Client[]) {
    for (let i = 0; i < 3; i++) for (const c of clients) await c.sync();
  }

  it('edits to different rows merge', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'one'), row(2, 'two'));
    edit(a, id, row(1, 'ONE'), row(2, 'two'));
    edit(b, id, row(1, 'one'), row(2, 'two'), row(3, 'three'));
    await settle(a, b);
    for (const c of [a, b]) {
      expect(c.rows('ONE')).toEqual(['ONE', 'two', 'three']);
      expect(c.titles()).toHaveLength(1);
      expect(c.copies).toEqual([]);
    }
    expect(live(server)).toHaveLength(1);
  });

  it('a merge of the open sheet starts what shows it again', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'one'), row(2, 'two'));
    const before = b.store.epoch(id);
    edit(a, id, row(1, 'ONE'), row(2, 'two'));
    edit(b, id, row(1, 'one'), row(2, 'TWO'));
    await a.sync(); await b.sync();
    expect(b.store.epoch(id)).toBe(before + 1);
    expect(currentSheet(b.store.get()).rows.map((r) => r.latex)).toEqual(['ONE', 'TWO']);
  });

  it('edits to the same row keep both: the first stays, the second becomes a conflict copy', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'x'));
    edit(a, id, row(1, 'x+1'));
    edit(b, id, row(1, 'x+2'));
    await settle(a, b);
    for (const c of [a, b]) expect(c.titles()).toEqual(['x+1', 'x+2 (conflict copy)']);
    expect(record(b, id).sheet.rows).toEqual([row(1, 'x+1')]);
    expect(b.copies).toHaveLength(1);
    // The one who was typing stays on what they typed.
    expect(b.store.get().currentId).toBe(b.copies[0]);
    expect(live(server)).toHaveLength(2);
  });

  it('deleted for good on the server while edited here: the edits become a new sheet', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'x'));
    remove(a, id);
    await a.sync();
    expect(server.sheets(USER)[0].deleted_at).not.toBeNull();
    server.purge(id);
    edit(b, id, row(1, 'x'), row(2, 'still working on it'));
    await settle(a, b);
    for (const c of [a, b]) expect(c.titles()).toEqual(['x (conflict copy)']);
    expect(b.rows('x (conflict copy)')).toEqual(['x', 'still working on it']);
    expect(b.store.records().has(id)).toBe(false);
  });

  it('deleted for good on the server, untouched here: gone', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'x'));
    remove(a, id);
    await a.sync();
    server.purge(id);
    await settle(a, b);
    expect(b.titles()).toEqual([]);
  });

  it('deleted on one device, edited on another: the edit wins either way round', async () => {
    for (const deleterFirst of [true, false]) {
      const server = createFakeServer();
      const { a, b, id } = await both(server, row(1, 'x'));
      remove(a, id);
      edit(b, id, row(1, 'x'), row(2, 'more'));
      if (deleterFirst) await a.sync();
      await b.sync();
      await settle(a, b);
      for (const c of [a, b]) expect(c.rows('x')).toEqual(['x', 'more']);
      expect(live(server)).toHaveLength(1);
    }
  });

  it('deleting moves the sheet to the trash everywhere; Undo brings it back', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'x'));
    remove(a, id);
    await settle(a, b);
    expect(server.sheets(USER)[0]).toMatchObject({ rows: [row(1, 'x')] });
    expect(server.sheets(USER)[0].deleted_at).not.toBeNull();
    expect(b.titles()).toEqual([]);
    // After the server knows, this tab still has it for Undo.
    a.store.restore(id);
    await settle(a, b);
    expect(live(server)).toHaveLength(1);
    expect(b.titles()).toEqual(['x']);
  });

  it('a sheet deleted before its first push ever arrived leaves nothing behind', async () => {
    const server = createFakeServer();
    const a = client(server);
    const never = write(a, row(1, 'never sent'));
    remove(a, never);
    await a.sync();
    expect(server.sheets(USER)).toEqual([]);
    // Sent, the answer lost, then deleted: the server has it, so it must be told.
    const id = write(a, row(1, 'sent'));
    a.net.next = ['unanswered'];
    await a.sync();
    remove(a, id);
    await a.sync(); await a.sync();
    expect(live(server)).toEqual([]);
    expect(server.sheets(USER)[0].deleted_at).not.toBeNull();
    expect(unsavedCount(a.store.records())).toBe(0);
  });

  it('a rename on one device and an edit on another both land', async () => {
    const server = createFakeServer();
    const { a, b, id } = await both(server, row(1, 'x'));
    clock += 1000;
    a.store.update((s, now) => renameSheet(s, id, 'Physics', now));
    edit(b, id, row(1, 'x'), row(2, 'y'));
    await settle(a, b);
    for (const c of [a, b]) expect(c.rows('Physics')).toEqual(['x', 'y']);
  });
});

describe('limits and refusals', () => {
  it('the first sign-in adds the device\'s sheets, newest first; past the plan\'s limit they stay here, marked', async () => {
    const server = createFakeServer({ maxSheets: 2 });
    const a = client(server, { start: false });
    const ids = [write(a, row(1, 'oldest')), write(a, row(1, 'middle')), write(a, row(1, 'newest'))];
    a.store.adopt(USER);
    a.engine.start(USER);
    await a.sync();
    expect(a.net.pulls[0]).toBe(0);
    expect(live(server).map((s) => (s.rows as Row[])[0].latex).sort()).toEqual(['middle', 'newest']);
    expect(isRejected(record(a, ids[0]))).toBe(true);
    expect(notSavedReason(record(a, ids[0]))).toMatch(/sheet limit/);
    expect(a.titles()).toEqual(['middle', 'newest', 'oldest']);
    expect(unsavedCount(a.store.records())).toBe(1);
    // Not sent again as it is.
    const pushes = a.net.pushes.length;
    await a.sync();
    expect(a.net.pushes.length).toBe(pushes);
  });

  it('a refused sheet is tried again by the next session', async () => {
    const server = createFakeServer({ maxSheets: 0 });
    const storage = createMemoryStorage();
    const a = client(server, { storage });
    const id = write(a, row(1, 'x'));
    await a.sync();
    expect(isRejected(record(a, id))).toBe(true);
    const again = client(createFakeServer(), { storage });
    await again.sync();
    expect(isDirty(record(again, id))).toBe(false);
  });

  it('an id that is another account\'s: the sheet gets a new one', async () => {
    const server = createFakeServer();
    const other = client(server, { user: 'user-2' });
    const id = write(other, row(1, 'theirs'));
    await other.sync();
    const a = client(server);
    await a.sync();
    write(a, row(1, 'first'));
    a.store.update((s, now) => addSheet(s, now, id));
    a.store.update((s, now) => setSheetRows(s, id, [row(1, 'mine')], now));
    await a.sync(); await a.sync();
    expect(a.store.get().currentId).not.toBe(id);
    expect(a.rows('mine')).toEqual(['mine']);
    expect(live(server).map((s) => (s.rows as Row[])[0].latex).sort()).toEqual(['first', 'mine']);
    expect(live(server, 'user-2').map((s) => (s.rows as Row[])[0].latex)).toEqual(['theirs']);
  });

  it('a sheet over the server\'s limits is not sent, and one the server refuses is not resent', async () => {
    const server = createFakeServer();
    const a = client(server);
    const id = write(a, row(1, 'x'.repeat(4001)));
    await a.sync();
    expect(a.net.pushes).toEqual([]);
    expect(notSavedReason(record(a, id))).toMatch(/4,000/);
    edit(a, id, row(1, 'short'));
    await a.sync();
    expect(isDirty(record(a, id))).toBe(false);
  });

  it('one account never sees another\'s sheets', async () => {
    const server = createFakeServer();
    const a = client(server), other = client(server, { user: 'user-2' });
    write(a, row(1, 'mine'));
    await a.sync(); await other.sync();
    expect(other.titles()).toEqual([]);
  });
});

describe('when a round fails', () => {
  it('no connection: retried later, waiting longer each time, up to a minute', async () => {
    const server = createFakeServer();
    const a = client(server, { random: () => 0.5 });
    await a.sync();
    write(a, row(1, 'a'));
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      a.net.next = ['lost'];
      await a.sync();
      waits.push(a.timers.at(-1)!.ms);
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    expect(a.phases.at(-1)).toBe('offline');
    expect(needsPush([...a.store.records().values()][0])).toBe(true);
    // Back online: straight away, and the count starts over.
    a.engine.wake();
    await a.sync();
    expect(a.phases.at(-1)).toBe('idle');
    a.net.next = ['lost'];
    edit(a, a.store.get().currentId, row(1, 'ab'));
    await a.sync();
    expect(a.timers.at(-1)!.ms).toBe(1000);
  });

  it('the session expiring mid-round stops sync and keeps everything; signing in again resumes', async () => {
    const server = createFakeServer();
    const a = client(server);
    await a.sync();
    const first = write(a, row(1, 'pushed'));
    a.net.next = ['ok', 'auth'];
    await a.sync();
    expect(a.phases.at(-1)).toBe('auth');
    expect(a.timers).toEqual([]);
    const second = write(a, row(1, 'typed while stopped'));
    await a.sync();
    a.engine.request();
    expect(a.net.pushes).toHaveLength(1);
    expect(a.titles()).toEqual(['pushed', 'typed while stopped']);
    expect(record(a, first).baseSeq).toBe(1);
    expect(a.store.cursor()).toBe(0);
    expect(needsPush(record(a, second))).toBe(true);

    a.engine.start(USER);
    await a.sync();
    expect(a.phases.at(-1)).toBe('idle');
    expect(live(server)).toHaveLength(2);
    expect(a.store.cursor()).toBe(2);
  });

  it('a refusal that retrying won\'t fix backs off for minutes', async () => {
    const server = createFakeServer();
    const a = client(server, { transport: { push: async () => { throw new Error('column does not exist'); }, pull: async () => [] } });
    await a.sync();
    write(a, row(1, 'a'));
    await a.sync();
    expect(a.phases.at(-1)).toBe('error');
    expect(a.timers.at(-1)!.ms).toBeGreaterThanOrEqual(150_000);
    expect(needsPush([...a.store.records().values()][0])).toBe(true);
  });

  it('signing out while a push is away: its answer is not applied to whoever is next', async () => {
    const server = createFakeServer();
    const a = client(server);
    const id = write(a, row(1, 'a'));
    let letGo = () => {};
    a.net.hold = new Promise<void>((resolve) => { letGo = resolve; });
    const round = a.sync();
    await Promise.resolve();
    a.engine.stop();
    a.store.switchOwner(null, false);
    letGo();
    await round;
    expect(a.store.records().has(id)).toBe(false);
    expect(a.store.owner()).toBeNull();
    expect(a.store.cursor()).toBe(0);
    expect(a.phases.at(-1)).toBe('off');
  });
});

describe('when rounds run', () => {
  it('an edit is pushed 2 s after typing pauses, and at most 10 s after it began', async () => {
    const server = createFakeServer();
    const a = client(server);
    await a.sync();
    const id = write(a, row(1, 'a'));
    expect(a.timers.at(-1)!.ms).toBe(2000);
    for (let i = 0; i < 9; i++) { edit(a, id, row(1, `a${i}`)); }
    // 9 s of typing since the timer first started: 1 s left, not 2.
    expect(a.timers.at(-1)!.ms).toBe(1000);
    clock += 1000;
    a.timers.at(-1)!.run();
    await a.sync();
    expect(live(server)[0].rows).toEqual([row(1, 'a8')]);
  });

  it('one round at a time; asked again meanwhile, it runs once more after', async () => {
    const server = createFakeServer();
    const a = client(server);
    await a.sync();
    const pulls = a.net.pulls.length;
    const first = a.sync();
    a.engine.request(); a.engine.request();
    expect(a.sync()).toBe(first);
    await first;
    expect(a.net.pulls.length).toBe(pulls + 2);
  });

  it('only the tab holding the lock syncs by itself; another takes over when it goes', async () => {
    const server = createFakeServer();
    const tabs = createTabs();
    const waiting: (() => void)[] = [];
    let held = false;
    const lock = (_name: string, run: () => Promise<void>) => {
      const take = () => { held = true; void run().then(() => { held = false; waiting.shift()?.(); }); };
      if (held) waiting.push(take); else take();
    };
    const sa = tabs.storage(), sb = tabs.storage();
    const a = client(server, { storage: sa, lock });
    const b = client(server, { storage: sb, lock });
    sa.attach(a.store); sb.attach(b.store);
    await a.sync();
    expect([a.phases.at(-1), b.phases.at(-1)]).toEqual(['idle', 'follower']);

    // Typing in the follower: it saves, and the leader, hearing of it, schedules the push.
    const id = write(b, row(1, 'typed in the other tab'));
    b.store.flush();
    expect(b.timers).toEqual([]);
    a.timers.length = 0;
    tabs.deliver();
    expect(a.timers.at(-1)!.ms).toBe(2000);
    await a.sync();
    tabs.deliver();
    expect(isDirty(record(b, id))).toBe(false);
    expect(live(server)).toHaveLength(1);

    a.engine.stop();
    await Promise.resolve(); await Promise.resolve();
    await b.sync();
    expect(b.phases.at(-1)).toBe('idle');
    edit(b, id, row(1, 'now the leader'));
    expect(b.timers.at(-1)!.ms).toBe(2000);
  });

  it('two tabs that both think they lead do no harm', async () => {
    const server = createFakeServer();
    const tabs = createTabs();
    const sa = tabs.storage(), sb = tabs.storage();
    const a = client(server, { storage: sa }), b = client(server, { storage: sb });
    sa.attach(a.store); sb.attach(b.store);
    const id = write(a, row(1, 'one'), row(2, 'two'));
    a.store.flush(); tabs.deliver();
    // Both push the same change at once, then both pull.
    await Promise.all([a.sync(), b.sync()]);
    tabs.deliver();
    edit(b, id, row(1, 'one'), row(2, 'TWO'));
    b.store.flush();
    await Promise.all([b.sync(), a.sync()]);
    tabs.deliver();
    await Promise.all([a.sync(), b.sync()]);
    tabs.deliver();
    expect(live(server)).toHaveLength(1);
    expect(live(server)[0].rows).toEqual([row(1, 'one'), row(2, 'TWO')]);
    for (const c of [a, b]) {
      expect(c.titles()).toEqual(['one']);
      expect(isDirty(record(c, id))).toBe(false);
      expect(c.copies).toEqual([]);
    }
  });

  it('before signing out, a tab that is not the leader can still push', async () => {
    const server = createFakeServer();
    const a = client(server, { lock: () => {} });
    write(a, row(1, 'a'));
    a.engine.request();
    expect(a.net.pushes).toEqual([]);
    await a.engine.flush();
    expect(live(server)).toHaveLength(1);
    expect(a.phases.at(-1)).toBe('follower');
  });
});

// ── Many random runs ─────────────────────────────────────────────────────────

/** 2 or 3 devices of one account do random things over a network that loses
 *  requests, loses answers and repeats requests, and devices restart. Then the
 *  network heals. Every device must end up with what the server has, and
 *  every piece of text anyone typed and nobody removed must still be in a
 *  sheet (the original or a conflict copy). */
async function simulate(seed: number) {
  const random = seeded(seed);
  // The same ids on every run of this seed, whatever ran before.
  made = seed * 100;
  clock = T;
  const pick = <V>(list: V[]): V => list[Math.floor(random() * list.length)];
  const server = createFakeServer({ maxSheets: 10_000 });
  const storages = Array.from({ length: 2 + Math.floor(random() * 2) }, () => createMemoryStorage());
  const clients = storages.map((storage) => client(server, { storage, random }));
  /** Text typed and not removed since by whoever could see it. */
  const alive = new Set<string>();
  let tokens = 0, rowIds = 1;
  const token = () => { const t = `t${tokens++}`; alive.add(t); return t; };
  const visible = (c: Client) => c.store.get().sheets.filter((s) => sheetPreview(s) !== null || s.name);

  for (let step = 0; step < 220; step++) {
    clock += 500;
    const i = Math.floor(random() * clients.length);
    const c = clients[i];
    const sheets = visible(c);
    const dice = random();
    if (dice < 0.12 || sheets.length === 0) {
      write(c, row(rowIds++, token()));
    } else if (dice < 0.5) {
      // Type: change a row, add one, or remove one.
      const sheet = pick(sheets);
      const rows = [...sheet.rows];
      const kind = random();
      if (kind < 0.45 && rows.length > 0) {
        const at = Math.floor(random() * rows.length);
        alive.delete(rows[at].latex);
        rows[at] = { ...rows[at], latex: token(), committed: true };
      } else if (kind < 0.85 || rows.length <= 1) {
        rows.splice(Math.floor(random() * (rows.length + 1)), 0, row(rowIds++, token()));
      } else {
        alive.delete(rows.splice(Math.floor(random() * rows.length), 1)[0].latex);
      }
      c.store.update((s, now) => setSheetRows(selectSheet(s, sheet.id), sheet.id, rows, now));
    } else if (dice < 0.56) {
      const sheet = pick(sheets);
      c.store.update((s, now) => renameSheet(s, sheet.id, `n${tokens++}`, now));
    } else if (dice < 0.62) {
      const sheet = pick(sheets);
      for (const r of sheet.rows) alive.delete(r.latex);
      remove(c, sheet.id);
    } else if (dice < 0.66) {
      // The trash's 30-day job.
      const trashed = server.sheets(USER).filter((s) => s.deleted_at && !s.purged_at);
      if (trashed.length > 0) server.purge(pick(trashed).id);
    } else if (dice < 0.7) {
      // The tab is closed and opened again.
      c.store.flush();
      c.engine.stop();
      clients[i] = client(server, { storage: storages[i], random });
    } else {
      c.net.next = Array.from({ length: 4 }, () => {
        const fate = random();
        return fate < 0.6 ? 'ok' : fate < 0.75 ? 'lost' : fate < 0.9 ? 'unanswered' : 'twice';
      });
      await c.sync();
      c.net.next = [];
    }
    c.store.flush();
  }

  // The network heals; everyone syncs until nothing moves.
  for (let pass = 0; pass < 12; pass++) {
    for (const c of clients) { c.engine.wake(); await c.sync(); }
  }

  // A sheet whose rows were all removed reads back from storage as one blank row.
  const rowsOf = (rows: Row[]) => (rows.every((r) => !r.latex) ? [] : rows);
  const onServer = new Map(live(server).map((s) => [s.id, { name: s.name, rows: rowsOf(s.rows as Row[]) }]));
  for (const c of clients) {
    expect(unsavedCount(c.store.records()), `seed ${seed}: something left unsent`).toBe(0);
    const here = new Map([...c.store.records().values()].filter((r) => !r.deleted).map((r) => [r.sheet.id, { name: r.sheet.name, rows: rowsOf(r.sheet.rows) }]));
    // A blank sheet the device is on was never the server's business.
    for (const [id, s] of here) if (!onServer.has(id) && s.name === null && s.rows.every((r) => !r.latex)) here.delete(id);
    expect(here, `seed ${seed}: a device differs from the server`).toEqual(onServer);
  }
  const text = new Set([...onServer.values()].flatMap((s) => s.rows.map((r) => r.latex)));
  const lost = [...alive].filter((t) => !text.has(t));
  expect(lost, `seed ${seed}: typed text was lost`).toEqual([]);
}

/** The same, with one device having two tabs open on one storage: one leads,
 *  both are typed in, and their saves and storage events arrive in any order. */
async function simulateTabs(seed: number) {
  const random = seeded(seed);
  // The same ids on every run of this seed, whatever ran before.
  made = seed * 100;
  clock = T;
  const pick = <V>(list: V[]): V => list[Math.floor(random() * list.length)];
  const server = createFakeServer({ maxSheets: 10_000 });
  const tabs = createTabs();
  const sa = tabs.storage(), sb = tabs.storage();
  const leader = client(server, { storage: sa, random });
  const follower = client(server, { storage: sb, random, lock: () => {} });
  sa.attach(leader.store); sb.attach(follower.store);
  const clients = [leader, follower, client(server, { random })];
  const alive = new Set<string>();
  let tokens = 0, rowIds = 1;
  const token = () => { const t = `t${tokens++}`; alive.add(t); return t; };
  const visible = (c: Client) => c.store.get().sheets.filter((s) => sheetPreview(s) !== null || s.name);

  for (let step = 0; step < 260; step++) {
    clock += 500;
    const c = pick(clients);
    const sheets = visible(c);
    const dice = random();
    if (dice < 0.08 || sheets.length === 0) {
      write(c, row(rowIds++, token()));
    } else if (dice < 0.45) {
      const sheet = pick(sheets);
      const rows = [...sheet.rows];
      const kind = random();
      if (kind < 0.45 && rows.length > 0) {
        const at = Math.floor(random() * rows.length);
        alive.delete(rows[at].latex);
        rows[at] = { ...rows[at], latex: token(), committed: true };
      } else if (kind < 0.85 || rows.length <= 1) {
        rows.splice(Math.floor(random() * (rows.length + 1)), 0, row(rowIds++, token()));
      } else {
        alive.delete(rows.splice(Math.floor(random() * rows.length), 1)[0].latex);
      }
      c.store.update((s, now) => setSheetRows(selectSheet(s, sheet.id), sheet.id, rows, now));
    } else if (dice < 0.5) {
      const sheet = pick(sheets);
      for (const r of sheet.rows) alive.delete(r.latex);
      remove(c, sheet.id);
    } else if (dice < 0.68) {
      // The save timer fires.
      c.store.flush();
    } else if (dice < 0.84) {
      tabs.deliver();
    } else if (c !== follower) {
      c.net.next = Array.from({ length: 4 }, () => {
        const fate = random();
        return fate < 0.7 ? 'ok' : fate < 0.8 ? 'lost' : fate < 0.92 ? 'unanswered' : 'twice';
      });
      await c.sync();
      c.net.next = [];
    }
  }

  for (let pass = 0; pass < 12; pass++) {
    for (const c of clients) {
      c.store.flush();
      tabs.deliver();
      if (c !== follower) { c.engine.wake(); await c.sync(); }
      tabs.deliver();
    }
  }

  const rowsOf = (rows: Row[]) => (rows.every((r) => !r.latex) ? [] : rows);
  const onServer = new Map(live(server).map((s) => [s.id, { name: s.name, rows: rowsOf(s.rows as Row[]) }]));
  for (const c of clients) {
    expect(unsavedCount(c.store.records()), `seed ${seed}: something left unsent`).toBe(0);
    const here = new Map([...c.store.records().values()].filter((r) => !r.deleted).map((r) => [r.sheet.id, { name: r.sheet.name, rows: rowsOf(r.sheet.rows) }]));
    for (const [id, s] of here) if (!onServer.has(id) && s.name === null && s.rows.every((r) => !r.latex)) here.delete(id);
    expect(here, `seed ${seed}: tab ${clients.indexOf(c)} differs from the server`).toEqual(onServer);
  }
  const text = new Set([...onServer.values()].flatMap((s) => s.rows.map((r) => r.latex)));
  expect([...alive].filter((t) => !text.has(t)), `seed ${seed}: typed text was lost`).toEqual([]);
}

describe('random runs of 2 to 3 devices over a bad network', () => {
  it('always converge, and lose nothing anyone typed', async () => {
    for (let seed = 1; seed <= Number(process.env.SEEDS ?? 150); seed++) await simulate(seed);
  }, 300_000);

  it('also with two tabs open on one of them', async () => {
    for (let seed = 1; seed <= Number(process.env.SEEDS ?? 150); seed++) await simulateTabs(seed);
  }, 300_000);
});
