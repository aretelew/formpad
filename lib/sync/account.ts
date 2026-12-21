// Whose sheets this device holds, as people sign in and out. The rule: once
// `user` is signed in, the store's sheets are theirs and the engine runs for
// them. settle() brings that about from whatever is true now, whether the
// session or the store (another tab) changed:
//
// - The sheets are the user's: sync.
// - They are nobody's, made here signed out: ask before adding them. None: just begin.
// - They are another account's: set aside for its return, never added to this one.
//
// No browser or Supabase here, so all of it is tested in Node;
// components/sheetSync.ts passes on the session.

import type { SheetStore } from '../sheetStore';
import type { SyncEngine } from './engine';
import { sheetCount, unsavedCount } from './record';

export type SignOutResult =
  | { status: 'done' }
  /** Nothing happened: this many sheets would be lost. */
  | { status: 'unsaved'; count: number }
  | { status: 'failed'; message: string };

/** How long signing out waits for a last push. */
const LAST_PUSH = 4000;

const within = (work: Promise<unknown>, ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    void work.catch(() => {}).finally(() => { clearTimeout(timer); resolve(); });
  });

export type AccountSync = ReturnType<typeof createAccountSync>;

export function createAccountSync({ store, engine, onFull }: {
  store: SheetStore;
  engine: SyncEngine;
  /** Sheets couldn't be set aside, storage being full: sync stays off. */
  onFull: () => void;
}) {
  /** The account to sync as. null: signed out, or on the way there. */
  let user: string | null = null;

  function setAside(next: string) {
    if (store.switchOwner(next, true)) return;
    user = null;
    onFull();
  }

  function settle() {
    if (user !== null) {
      const owner = store.owner();
      if (owner === null) { if (sheetCount(store.records()) === 0) store.adopt(user); }
      else if (owner !== user) setAside(user);
    }
    const ready = user !== null && store.owner() === user;
    if (!ready) engine.stop();
    else if (engine.phase() === 'off') engine.start(user!);
  }

  store.subscribe(() => {
    // Another tab signed out, or into another account, and changed the sheets'
    // owner: this tab's session is about to follow. Until then, don't undo that.
    if (engine.phase() !== 'off' && store.owner() !== user) user = null;
    settle();
  });

  /** The session was read, renewed or lost. Lost isn't signing out: the sheets
   *  stay, since what isn't sent yet must not be lost to that. */
  function setUser(next: string | null) {
    if (next !== user) engine.stop();
    user = next;
    settle();
    // A new session for the same user: what stopped sync is gone.
    if (user !== null && store.owner() === user) engine.start(user);
  }

  return {
    setUser,

    /** How many sheets made signed out wait for an answer; null when there is nothing to ask. */
    importCount: (): number | null =>
      user !== null && store.owner() === null ? sheetCount(store.records()) : null,

    /** Adds the sheets made signed out to the account, or sets them aside until sign-out. */
    answerImport(add: boolean) {
      if (user === null || store.owner() !== null) return;
      if (add) store.adopt(user);
      else setAside(user);
      settle();
    },

    /** Signs out and clears the account's sheets from this device (other tabs
     *  follow). First tries to send what is waiting; if that leaves sheets that
     *  exist only here, stops and says so, unless `evenIfUnsaved`. `revoke`
     *  ends the session, and returns why if it couldn't: nothing is cleared then. */
    async signOut(revoke: () => Promise<string | null>, evenIfUnsaved: boolean): Promise<SignOutResult> {
      if (store.owner() !== null) {
        store.flush();
        await within(engine.flush(), LAST_PUSH);
        const count = unsavedCount(store.records());
        if (count > 0 && !evenIfUnsaved) return { status: 'unsaved', count };
      }
      const leaving = user;
      setUser(null);
      const message = await revoke();
      if (message !== null) {
        setUser(leaving);
        return { status: 'failed', message };
      }
      if (store.owner() !== null) store.switchOwner(null, false);
      return { status: 'done' };
    },
  };
}
