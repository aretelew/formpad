import { describe, expect, it, vi } from 'vitest';
import { addSheet, currentSheet, setSheetRows } from '../sheets';
import { createSheetStore } from '../sheetStore';
import { createAccountSync } from './account';
import { createSyncEngine, SyncError, type SyncTransport } from './engine';
import { createFakeServer, createTabs } from './fakeServer';

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** A browser: one storage, several tabs, a session each tab hears of when told. */
function browser(server = createFakeServer()) {
  const tabs = createTabs();
  let connected = true;
  return {
    server, tabs,
    connect(on: boolean) { connected = on; },
    tab() {
      const storage = tabs.storage();
      const store = createSheetStore({ storage, onError: () => {} });
      storage.attach(store);
      let user = '';
      const via = <T,>(call: (t: SyncTransport) => Promise<T>) =>
        connected ? call(server.as(user)) : Promise.reject(new SyncError('offline', 'no connection'));
      let nextRow = 9e12;
      const engine = createSyncEngine({
        store, newId: () => crypto.randomUUID(), newRowId: () => nextRow++, log: () => {},
        transport: { pull: (since, limit) => via((t) => t.pull(since, limit)), push: (changes) => via((t) => t.push(changes)) },
        lock: (_name, held) => { void held(); },
      });
      const onFull = vi.fn();
      const account = createAccountSync({ store, engine, onFull });
      return {
        store, engine, account, onFull, storage,
        signIn(id: string) { user = id; account.setUser(id); return settled(); },
        type(latex: string) {
          store.update((s, now) => addSheet(s, now));
          store.update((s, now) => setSheetRows(s, currentSheet(s).id, [{ id: 1, latex, committed: false }], now + 1));
        },
        listed: () => store.get().sheets.map((s) => s.rows[0].latex).filter(Boolean).sort(),
      };
    },
  };
}
const held = (b: ReturnType<typeof browser>, user: string) => b.server.sheets(user).map((s) => (s.rows as { latex: string }[])[0].latex).sort();
const revoked = async () => null;

describe('signing in', () => {
  it('begins at once on a device with no sheets', async () => {
    const tab = browser().tab();
    await tab.signIn('ann');
    expect(tab.account.importCount()).toBeNull();
    expect(tab.store.owner()).toBe('ann');
    expect(tab.engine.phase()).toBe('idle');
  });

  it('asks about sheets made signed out, and sends nothing until answered', async () => {
    const b = browser(), tab = b.tab();
    tab.type('a');
    await tab.signIn('ann');
    expect(tab.account.importCount()).toBe(1);
    expect(tab.engine.phase()).toBe('off');
    expect(held(b, 'ann')).toEqual([]);
    tab.account.answerImport(true);
    await settled();
    expect(tab.account.importCount()).toBeNull();
    expect(held(b, 'ann')).toEqual(['a']);
  });

  it('kept on the device: set aside, never sent, and back after signing out', async () => {
    const b = browser(), tab = b.tab();
    tab.type('a');
    await tab.signIn('ann');
    tab.account.answerImport(false);
    await settled();
    expect(tab.listed()).toEqual([]);
    expect(tab.engine.phase()).toBe('idle');
    expect(held(b, 'ann')).toEqual([]);
    expect(await tab.account.signOut(revoked, false)).toEqual({ status: 'done' });
    expect(tab.listed()).toEqual(['a']);
    expect(tab.account.importCount()).toBeNull();
  });

  it('an answer in one tab answers for the others', async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.type('a');
    one.store.flush();
    b.tabs.deliver();
    await one.signIn('ann');
    await two.signIn('ann');
    expect(two.account.importCount()).toBe(1);
    one.account.answerImport(true);
    b.tabs.deliver();
    await settled();
    expect(two.account.importCount()).toBeNull();
    expect(two.engine.phase()).toBe('idle');
  });

  it('another account’s sheets are set aside for its return', async () => {
    const b = browser(), tab = b.tab();
    await tab.signIn('ann');
    b.connect(false);
    tab.type('hers');
    tab.account.setUser(null);
    expect(tab.listed()).toEqual(['hers']);
    b.connect(true);
    await tab.signIn('bob');
    expect(tab.listed()).toEqual([]);
    expect(held(b, 'bob')).toEqual([]);
    tab.account.setUser(null);
    await tab.signIn('ann');
    expect(tab.listed()).toEqual(['hers']);
    expect(held(b, 'ann')).toEqual(['hers']);
  });

  it('sheets that can’t be set aside stay, and sync stays off', async () => {
    const b = browser(), tab = b.tab();
    tab.type('a');
    tab.store.flush();
    await tab.signIn('ann');
    tab.storage.setItem = () => { throw new Error('full'); };
    tab.account.answerImport(false);
    expect(tab.onFull).toHaveBeenCalledOnce();
    expect(tab.listed()).toEqual(['a']);
    expect(tab.store.owner()).toBeNull();
    expect(tab.engine.phase()).toBe('off');
    expect(tab.account.importCount()).toBeNull();
  });
});

describe('signing out', () => {
  it('sends what is waiting first, then clears', async () => {
    const b = browser(), tab = b.tab();
    await tab.signIn('ann');
    tab.type('a');
    expect(await tab.account.signOut(revoked, false)).toEqual({ status: 'done' });
    expect(held(b, 'ann')).toEqual(['a']);
    expect(tab.listed()).toEqual([]);
    expect(tab.store.owner()).toBeNull();
  });

  it('warns about sheets that would be lost, and drops them only when told to', async () => {
    const b = browser(), tab = b.tab();
    await tab.signIn('ann');
    b.connect(false);
    tab.type('a');
    const revoke = vi.fn(revoked);
    expect(await tab.account.signOut(revoke, false)).toEqual({ status: 'unsaved', count: 1 });
    expect(revoke).not.toHaveBeenCalled();
    expect(tab.listed()).toEqual(['a']);
    expect(await tab.account.signOut(revoke, true)).toEqual({ status: 'done' });
    expect(tab.listed()).toEqual([]);
    tab.engine.stop();
  });

  it('that fails clears nothing, and sync goes on', async () => {
    const tab = browser().tab();
    await tab.signIn('ann');
    tab.type('a');
    expect(await tab.account.signOut(async () => 'no connection', false)).toEqual({ status: 'failed', message: 'no connection' });
    await settled();
    expect(tab.listed()).toEqual(['a']);
    expect(tab.engine.phase()).toBe('idle');
  });

  it('in one tab stops the others, whose session is a moment behind', async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    await one.signIn('ann');
    b.tabs.deliver();
    await two.signIn('ann');
    await one.account.signOut(revoked, false);
    b.tabs.deliver();
    await settled();
    expect(two.engine.phase()).toBe('off');
    expect(two.store.owner()).toBeNull();
    // It didn't take the emptied device back for the account.
    expect(one.store.owner()).toBeNull();
  });

  it('a session that ran out is not signing out', async () => {
    const tab = browser().tab();
    await tab.signIn('ann');
    tab.type('a');
    tab.account.setUser(null);
    expect(tab.listed()).toEqual(['a']);
    expect(tab.store.owner()).toBe('ann');
    expect(tab.engine.phase()).toBe('off');
  });
});
