# Sync

How the app keeps a signed-in user's sheets in step with their account. The server's side (tables, `pull_sheets`, `push_sheets`, limits, trash) is in [database.md](database.md); this is the client.

Signed out, nothing here runs: sheets live in the browser only.

## The pieces

| File | What it is |
| --- | --- |
| `lib/sync/record.ts` | What is kept for each sheet, and what follows from it: dirty, to push, not saved and why |
| `lib/sync/merge.ts` | Two versions of a sheet made into one, or into two |
| `lib/sync/protocol.ts` | What the two RPCs carry, and the records after each answer |
| `lib/sync/engine.ts` | Runs rounds: when, one at a time, and what to do when one fails. Transport, clock, timers, randomness and the lock are passed in |
| `lib/sync/account.ts` | Whose sheets the device holds, as people sign in and out |
| `lib/sync/saved.ts` | Reading records back, and the sheets saved before sync |
| `lib/sheetStore.ts` | The sheets in memory, and between tabs |
| `lib/sheetStorage.ts` | The sheets in local storage: the keys, and changing owner step by step |
| `lib/supabase/syncTransport.ts` | The two RPCs over supabase-js, and which failures are which |
| `components/sheetSync.ts` | Connects the above to the browser: auth events, online and visibility, the leader lock |
| `lib/sync/fakeServer.ts` | Tests only: the RPCs in memory, following the SQL |

## What is kept for each sheet

A sheet is stored as a record: the sheet itself plus

- `baseSeq`: the server's `seq` for the copy this one was last in step with. `null` means the server never had it.
- `base`: the server's copy at `baseSeq`, kept only while the sheet differs from it.
- `deleted`: in the trash.
- `sent`: for a sheet with no `baseSeq`, which versions a push has already carried (see lost answers below).
- `rejected`: the server's refusal, for the version it refused.

**A sheet is dirty when it has no `baseSeq`, or it has a `base`.** There is no dirty flag and no revision counter. Comparing with the server's copy is what makes the awkward cases come out right: an edit made while a push is on its way (the answer sets `base` to what was sent, which no longer equals the sheet), two tabs editing at once, and Undo of a delete that was never pushed (the sheet equals its base again, so nothing is sent).

Per account, the store also keeps the owner's user id and the pull cursor.

## A round

1. **Push** every dirty sheet, most recently changed first, 50 per call. Not pushed: a sheet nobody typed in, a sheet over a size limit, a sheet the server already rejected in this version, and the deleting of a sheet the server never had.
2. **Apply each answer:**
   - `applied`, `unchanged`: `baseSeq` becomes the returned `seq`, and `base` what was sent if the sheet has changed since.
   - `conflict`: merge with the returned copy (below).
   - `missing`: the server has no such sheet (a reset database). Push again as new, or forget it if it was being deleted.
   - `id_taken`: give the sheet a new id; it is pushed as new next round.
   - `rejected`: keep the sheet, mark it "not saved" in the sidebar with the reason, and don't send that version again. Editing it, or a new session, tries again.
3. **Pull** from the cursor, 200 at a time, until a page comes back short. A sheet with no local edits becomes the server's copy (or leaves, if trashed or deleted for good). One with local edits is merged now. The device's own pushes come back here and are skipped by their `seq`.

The cursor moves only to the `seq` of the last row pulled, never from a push's answer, and is saved after the sheets it covers. A round cut short anywhere is safe to repeat.

## When two sides changed the same sheet

The merge is three-way, by row id: the base, this device's version, the server's.

- A row changed on one side: that change. Changed the same way on both: one change.
- Rows added on either side are kept, each after the row it followed. (The blank row ↵ leaves at the end is kept once, not twice.)
- A row deleted on one side and edited on the other: the edit stays.
- The name: this device's if it was changed here, otherwise the server's.
- Trash: an edit beats it. Trashed here, edited on the server: the server's copy stays as it is. Trashed on the server, edited here: restored with the edit.
- The same new row id on both sides with different text: two rows, the local one renumbered.

If **the same row was changed differently on both sides**, nothing is merged: the server's version keeps the sheet's id, and this device's version is saved as a new sheet named "*title* (conflict copy)". The tab that was showing the sheet moves to the copy, so what was typed stays on screen, and a toast says so. The same happens when the server has deleted the sheet for good while it was being edited here.

A merge that changes anything leaves the sheet dirty, so the result is pushed on the next round, against the server's new `seq`.

**Lost answers.** If the push that creates a sheet arrives but its answer doesn't, the retry finds the sheet already there. Sent again unchanged, the server says `unchanged`. If it was edited meanwhile, the server says `conflict`: when the server's copy is one of the versions this device sent (`sent`), that copy is the base and the edit simply wins. If another device has changed it since, the base can't be known; the two are merged as if from nothing, which keeps every row of both and may show an edited row twice.

## The sheet that is open

The calculator reads its rows once, when it mounts. So when the open sheet's rows are replaced by something other than its own typing (a pull, a merge, another tab), the store counts up that sheet's `epoch`, and the calculator, keyed by sheet id and epoch, starts again from the new rows. Undo history and the cursor are lost at that moment.

That is rare by design: a sheet being typed in is dirty, so a pull merges into it rather than replacing it, and the epoch only moves if the merge changed the rows. Typing is never overwritten.

## When rounds run

- 2 seconds after the last edit, and no later than 10 seconds after the first.
- When the tab comes into view or gains focus, when the browser says it is back online, and every 60 seconds while visible. There is no realtime channel yet; this is how another device's change arrives.
- When the tab is hidden, at once, with whatever is waiting.
- One round at a time. Asked for another meanwhile, it runs once more after.

## Several tabs

**One tab syncs.** Each tab asks for the Web Lock `formpad-sync:<user id>` and holds it for as long as it is open; the holder is the leader. The others save to local storage as always; the leader hears the `storage` events and pushes. A tab that wants a round (it came into view) asks on a `BroadcastChannel`, and the leader runs it. Without Web Locks every tab syncs, which the server's checks make safe (the second of two identical pushes is `unchanged`).

**One key per sheet** (`formpad.sheet.<id>`), so tabs changing different sheets never overwrite each other. For the same sheet:

- A tab reads the key again just before writing it. If another tab wrote it since this tab last looked, the two versions are joined first (`joinRecords`): this tab's unsaved changes are merged onto the other's as changes to what this tab last saw, and what is known of the server comes from whichever knows more.
- A `storage` event for a sheet this tab has no unsaved changes to: the other tab's version is taken (and joined, if it was written from an older view of the server).

Reading and then writing is two steps, not one, so two tabs writing the same sheet within the same instant can still lose one write. It would take a sync answer for a sheet landing exactly as another tab saves that sheet.

Other keys: `formpad.sync` (owner and cursor), `formpad.current` (the sheet to open on), `formpad.stash.*` (below). The old `formpad.sheets` blob is read once, turned into per-sheet keys, and left in place as a backup until the sheets first change owner.

## Whose sheets are on the device

The sheets in local storage belong to one owner at a time: an account, or nobody.

- **Signing in with no sheets on the device:** the account becomes the owner; everything is pulled from 0.
- **Signing in with sheets already here:** the app asks. *Add to account* makes the account their owner, so they are pushed as new sheets. *Keep on this device only* sets them aside under `formpad.stash.guest`. Either way the account is then pulled from 0. Sync doesn't start until the question is answered.
- **Signing out:** a push first; if anything is still unsent or rejected, a warning with the count. Then `signOut()`, the account's sheets are removed from the device, and the sheets set aside come back. Other tabs notice the owner change and start over from storage.
- **The session running out** is not signing out: sync stops, the pill says so, and nothing is removed. Signing in again as the same user carries on, unsent edits included.
- **A different account signing in** over another's sheets (possible after a session ran out): the first account's sheets are set aside under its own user id and wait for it. They are never added to the second account.

Changing owner is done in steps that each leave storage belonging to exactly one owner, with the cursor reset first, so stopping between any two can't hand one owner's sheets to another or leave sheets that will never be pulled again.

## When a round fails

- **No answer, 408, 429, 5xx:** try again after a random wait of up to 1 s, 2 s, 4 s … capped at 60 s (full jitter). Coming back online or into view retries at once and resets the wait.
- **401 or an expired token:** refresh the session once and retry. If that fails, or the server says the user may not sync, stop until there is a new session. Local sheets and unsent edits are untouched.
- **Anything else** is a bug on one side: logged, and retried after a few minutes.

The pill at the foot of the sidebar shows the result: synced, syncing, offline (with how many sheets are waiting), or how many sheets the account couldn't take.

## Where this differs from the research notes

- **No revision counters** (`localRev`, `pushedRev`). Dirty is "differs from the server's copy", which needs no counter and stays right when two tabs edit one sheet.
- **`missing` recreates the sheet under the same id** rather than a new one: the id is free, since the server has no such row.
- **A pull merges into a dirty sheet at once** instead of waiting for the next push to conflict. Same function, one round sooner.
- **No `keepalive` request on page hide.** The push on hide is an ordinary request, which the browser may drop if the tab is closing. Nothing is lost: the edit is in local storage and goes on the next visit.
- **Rejected sheets are retried by each new session**, not on "plan changed", which the client has no event for.

## Tests

`npm test`. Beside unit tests for each rule, for the store (migration, trash, two tabs, changing owner) and for signing in and out (`lib/sync/account.test.ts`):

- `lib/sync/engine.test.ts` runs the engine against `lib/sync/fakeServer.ts`: lost answers, repeated requests, an edit during a push, paging at exactly the page size, merges, conflict copies, purge against edit, a session expiring mid-round, signing out mid-round, the leader lock, two tabs that both think they lead, backoff and the push delay.
- Two seeded random simulations, 150 runs each: 2 to 3 devices (and, in the second, two tabs sharing one device's storage) make random edits over a network that loses requests, loses answers and repeats requests, with restarts and trash purges. After the network heals, every device must equal the server, and every piece of text anyone typed and nobody removed must still be in some sheet. `SEEDS=5000 npm test` runs more.
