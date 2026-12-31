# Database

formpad's cloud side is one Supabase project (Postgres 17). It is where a signed-in user's sheets are stored, synced, shared and billed.

The schema is four migrations in `supabase/migrations/`, tested by pgTAP files in `supabase/tests/`. All four are applied to the hosted project (checked with `supabase migration list --remote`).

## Where sheets live

- **Signed out:** sheets exist only in the browser's local storage. Nothing is sent to the database.
- **Signed in:** the database holds the sheets. Local storage is a cache of them, so the app still opens and edits offline, and it is cleared on sign-out.
- **How much an account can hold** depends on its plan (see Plans).

**The first sign-in on a device** that already has sheets asks whether to add them to the account or keep them on the device only. Added, the client pushes each as a new sheet, most recently changed first. If the account's plan has room for only some, the rest come back `rejected` with `sheet_limit_reached`. Those stay in local storage, marked in the sidebar as not saved to the account. They are never dropped silently. Kept on the device, they are set aside and come back at sign-out. Because sign-out clears the cache, the app warns before signing out while any sheet has changes the account doesn't have.

The client's side of all this is described in [sync.md](sync.md).

## Local stack

A local copy of the whole project runs in Docker (Colima on macOS: `colima start` first). Its ports are 553xx, not the default 543xx, so it runs beside other projects' stacks.

- `supabase start` starts it; `supabase stop` stops it and keeps the data.
- `npm run dev:local` runs the app against it. `npm run dev` uses `.env.local`, the hosted project. Restart the dev server to switch: Next inlines the two `NEXT_PUBLIC_` values when it compiles.
- The emails with sign-up and password reset codes don't leave your machine: read them in Mailpit at http://127.0.0.1:55324. Their template is `supabase/templates/code.html`; restart the stack after changing it. The hosted project has its own copy, under Authentication > Emails ("Confirm signup" and "Magic link").
- Google sign-in works only on formpad.io. Against the local stack, its button leads to an error from Supabase ("provider is not enabled"). Against the hosted project from anywhere else, such as localhost or a preview deployment, it ends up on formpad.io, not signed in: only formpad.io is an allowed redirect (Authentication > URL Configuration).
- Studio (tables, SQL, auth users) is at http://127.0.0.1:55323.
- `supabase db reset` rebuilds the database from `supabase/migrations/`, wiping its data. Do this after a migration file changes or when the local schema looks wrong.
- `supabase test db` runs the pgTAP tests in `supabase/tests/`.

Analytics and the Edge Functions runtime are off in `supabase/config.jsonc`: under Colima the log collector can't mount the Docker socket, and there are no functions yet.

## Tables

| Table | Holds | Who writes |
| --- | --- | --- |
| `public.sheets` | One row per sheet: name, the expressions as one JSON document, trash state, sync counter | Its owner |
| `public.sheet_shares` | One row per live public link to a sheet | The sheet's owner |
| `public.plans` | One row per plan: its rank, how many sheets it allows, which features it has | Server only |
| `public.billing_customers` | Which Stripe customer a user is | Server only |
| `public.billing_subscriptions` | A mirror of the user's Stripe subscriptions | Server only (webhook) |
| `private.stripe_events` | Stripe event ids already handled | Server only (webhook) |

The `private` schema is not served by the Data API. It also holds the trigger functions, the rows validator, the `seq` sequence, small helpers (`lock_owner`, `is_anonymous`, `live_sheet_count`, the plan lookups) and the one function that reads a sheet for someone who isn't its owner.

Deleting a user (`auth.users`) deletes their sheets, links and billing rows by cascade. Cancel the Stripe subscription in the account-deletion route first; the database only drops its copy.

## How a sheet's rows are stored

Each sheet's rows are one `jsonb` document in `sheets.rows`, the same array the app already keeps: `[{ "id": number, "latex": string, "committed": boolean }, ...]`.

The alternative was a table row per expression. I chose the document because:

- **It matches how the app works.** The app loads, edits and saves a sheet as a whole. Nothing queries single expressions across sheets.
- **Sync stays simple and predictable.** One sheet is one unit with one revision number. A row-per-expression table needs an order column, a tombstone per expression, and several rows changing in one transaction for a single edit, and conflicts could then leave a sheet half from one device and half from another.
- **Writes are small.** A typical sheet is a few kilobytes, so a debounced save rewrites one small row and two index entries. Per-expression rows would save bytes only on large sheets, at the price of more rows, more index entries and more round trips.
- **Row ids need no change.** Ids only have to be unique inside one sheet, which the app's `Date.now()`-based numbers already are.

The cost: two devices editing different expressions of the same sheet while both are offline produce a conflict on the whole sheet, not a merge, as far as the server is concerned. It reports the conflict and the client decides (see below); the app's client merges the two by row. Live collaboration, if it comes, would want an operation log or a CRDT document next to this table; neither storage choice gives it for free, and the document is the easier one to move from.

Limits, all check constraints:

- name: 1 to 120 characters, not blank (null means unnamed)
- rows: an array of at most 500 rows, at most 256 KB as text
- each row: `id` a number, `latex` a string of at most 4,000 characters, `committed` a boolean; ids unique within the sheet; extra keys are allowed

How many sheets an account may hold is set by its plan, below.

## Plans

`plans` has one row per plan. The design assumes there will be more than one paid plan.

| Column | Meaning |
| --- | --- |
| `plan` | The name, e.g. `free`, `pro`. `billing_subscriptions.plan` must be one of these (foreign key). |
| `rank` | Higher is the better plan. Unique, 0 or more. `free` is 0, `pro` is 10; the gaps leave room to put a plan between two others. |
| `max_sheets` | How many sheets the account may hold. |
| `ai_explanations` | Feature: AI step-by-step explanations. |
| `available` | `false` once a plan is retired: it is no longer offered to new customers, but its subscribers keep it. The database only stores the flag; the pricing page and checkout are what must skip unavailable plans. |

It ships with `free` (rank 0, 100 sheets, no AI explanations) and `pro` (rank 10, 2,000 sheets, AI explanations). The rows are data: change a number, add a plan or retire one with an `update` or `insert`, from the dashboard or with the secret key. No migration is needed, and the change applies to the next write.

- **An account's plan** is the highest-ranked plan among its live subscriptions (`active` or `trialing`), otherwise `free`. A subscription whose payment failed (`past_due`) or that ended (`canceled`) does not count. `rank` decides, not the sheet limit: with a live `pro` and a live lower-ranked plan that allows more sheets, the account is on `pro`.
- **Features are columns.** Each feature that depends on the plan gets a boolean (or a number, for a limit) column, added by the migration that ships the feature, with a value for every plan. The same migration adds the column to `my_plan`. Sharing and sync are not tied to a plan today.
- **Checking a feature from the app:** `rpc('my_plan')` returns one row for the signed-in user, `{ plan, rank, max_sheets, ai_explanations, sheet_count }`. Test the feature column (`ai_explanations`), not the plan name, so a new plan needs no code change. For "this plan or better", compare `rank`. Check on the server for anything that matters. It also shows usage, to warn before the sheet limit.
- **Checking in SQL:** `private.plan_row_for(user_id)` returns the account's `plans` row, for a future policy, trigger or limit, e.g. `(select (private.plan_row_for((select auth.uid()))).ai_explanations)`. `private.plan_for(user_id)` returns just the name. Both run as the caller, so a signed-in user can only ask about themselves; the server can ask about anyone.
- **What counts:** every sheet that is not permanently deleted, including the trash. Trashed sheets count because they still hold their content and can be restored at any time; if they didn't, restoring could put an account over its limit, or the trash would be free extra storage. To make room, a user deletes sheets for good, or waits for the trash to empty.
- **Only creating a sheet is checked.** After a downgrade an account can be over its limit: every sheet stays readable, editable, trashable and restorable. New sheets are refused until the account is back under the limit or upgrades.
- **What the client sees:** `push_sheets` returns `rejected` with an `error` starting `sheet_limit_reached:` (a direct insert fails with the same message, SQLSTATE 23514).

The check runs in a trigger on insert, under the account's write lock, so two devices can't both take the last slot.

Rules for whoever edits the table:

- The `free` row must exist. Without it, creating sheets is refused (`sheet_limit_unknown`), not unlimited, and `my_plan` returns no row.
- A plan must have a row before it is sold. A subscription naming an unknown plan is refused by the foreign key, so the webhook fails and Stripe retries until the row is added.
- Retire a plan by setting `available = false`; don't delete it. A plan that any subscription row names (live or ended) cannot be deleted.
- Two plans cannot share a `rank`.

## Sync

### The counter

Every insert or update of a sheet gets a new `seq` from one database sequence, set by trigger. `seq` does two jobs:

- **Cursor.** A device remembers the highest `seq` it has pulled. "What changed?" is "my sheets with `seq` above my cursor".
- **Revision.** A device remembers the `seq` each sheet had when it last saw it, and sends that as `base_seq` when it pushes a change. The server applies the change only if the sheet still has that `seq`.

Client clocks are never used for ordering. The app's `createdAt` and `updatedAt` are stored as `client_created_at` and `client_updated_at`, as data, so the sidebar sorts the same on every device. `created_at`, `updated_at` and `deleted_at` are the server's clock.

Writes to one account's sheets are serialized by a per-owner advisory lock held until commit. Every writer takes it through `private.lock_owner(owner_id)`, the only function that touches the lock (a test checks this). That is what makes the cursor safe: an account's `seq` values become visible in increasing order, so a device at cursor N can never later miss a change numbered below N.

### Pull

`rpc('pull_sheets', { p_since: cursor, p_limit: 100 })` returns the caller's sheets with `seq > p_since`, lowest first, including trashed and permanently deleted ones. The new cursor is the `seq` of the last row. Fewer rows than the limit means the device is caught up. A new device starts at 0.

### Push

`rpc('push_sheets', { p_changes: [...] })` takes up to 50 changes per call (more is refused; send several calls). Each change is applied in its own subtransaction so one bad change can't undo the others, and Postgres caches only 64 subtransactions per transaction before it slows down. Each change:

```json
{
  "id": "uuid",
  "base_seq": 1234,
  "name": "string or null",
  "rows": [],
  "client_created_at": "ISO time, used on create only",
  "client_updated_at": "ISO time",
  "deleted": false,
  "purged": false
}
```

`base_seq` is null for a sheet the server has never had. Each change is judged on its own and comes back as `{ sheet_id, status, error, sheet }`:

| Status | Meaning | Client does |
| --- | --- | --- |
| `applied` | Written. `sheet` is the new server row. | Store `sheet.seq` as the sheet's revision, clear its dirty flag |
| `unchanged` | The server already holds exactly this. Nothing written. | Same as `applied`. This is what a retry after a lost response gets. |
| `conflict` | The sheet changed since `base_seq`. `sheet` is the server's row. Nothing written. | Resolve, see below |
| `missing` | `base_seq` was given but there is no such sheet | Push again with `base_seq: null` to recreate, or drop it |
| `id_taken` | The id belongs to another account | Give the local sheet a new id and push again |
| `rejected` | Breaks a limit. `error` names the constraint. | Show the user; don't retry unchanged |

One bad change never blocks the others in the batch.

### A sync round

(How the server expects to be used. The app's client pushes before it pulls and merges conflicts by row; see [sync.md](sync.md).)

1. Pull until caught up. For each returned sheet: if the local copy has no unsent edits, replace it (or remove it if `deleted_at` or `purged_at` is set). If it has unsent edits and the returned `seq` differs from the local revision, that is a conflict; resolve it now.
2. Push every sheet with unsent edits.
3. Handle the statuses.

A device's own pushes come back on its next pull. It recognizes them because the `seq` equals the revision it already stored, and skips them.

### Conflicts

The server never merges. It tells the client and returns its own copy. The rules the app follows, which keep every edit ([sync.md](sync.md) has the detail):

- Both sides edited: a three-way merge by row id, since the client knows the base it started from. If both changed the same row differently, the server's copy keeps the id and the local version is saved as a new sheet (a conflict copy).
- Local edit, server trashed: restore and apply the edit (push again with the new `base_seq` and `deleted: false`).
- Local trash, server edited: keep the server's edit and drop the local delete.
- Server permanently deleted: that is final. Keep the local edits as a new sheet if there are any, otherwise remove the sheet.

### Trash and tombstones

- **Trash** is `deleted_at` set (push `deleted: true`). The content stays, and `deleted: false` restores it.
- **Delete for good** is `purged_at` set (push `purged: true`). The server erases the name and rows and keeps the empty row as a tombstone so other devices learn of it. A purged sheet can never change again.
- Clients cannot hard-delete: there is no `DELETE` grant on `sheets`.

**The trash empties itself after 30 days.** A pg_cron job, `purge-expired-trash`, runs every 15 minutes and calls `private.purge_expired_trash()`, which permanently deletes sheets whose `deleted_at` is more than 30 days old. It purges exactly as a user does, by setting `purged_at`, so the same trigger erases the content, issues a new `seq` (other devices pull the tombstone) and drops the share link. It works oldest first, about 1,000 sheets per run, owner by owner, and running it twice does nothing the second time. Restoring a sheet before the job reaches it saves it. The 30 days and the batch size are the function's parameters.

**Tombstones are kept forever** for now. They are tiny: the content is gone. Removing old ones later needs three things: a retention period (say 180 days after `purged_at`); a job that hard-deletes tombstones older than that; and a rule for stale devices, because a device whose cursor is older than the oldest tombstone still kept can no longer learn what was deleted. Such a device must throw away its cache and pull again from 0, so the server would have to expose the oldest `seq` it still vouches for, and the client compare its cursor with it before each pull.

## Sharing by link

The owner creates a link by inserting `{ sheet_id }` into `sheet_shares`. The server fills in the token: 32 random bytes from `gen_random_bytes`, base64url, 43 characters. A client cannot supply or change a token (the only insertable column is `sheet_id`, and there is no update grant). There is one link per sheet; to rotate it, delete and insert.

Anyone with the token, signed in or not, calls `rpc('get_shared_sheet', { p_token })` and gets `name`, `rows` and `updated_at`. No ids and no owner come back. No rows means the token is wrong, the link was revoked, or the sheet is in the trash; the caller cannot tell which.

- **Revoking** is deleting the `sheet_shares` row. The next call finds nothing: there is no cache or expiry to wait for.
- **The link is live**, not a snapshot: one lasting link that always shows the sheet as it is now.
- **Trash:** while the sheet is in the trash the link returns nothing. Restoring the sheet makes the same link work again.
- **Deleting for good**, by the user or by the 30-day job, deletes the `sheet_shares` row. The token never works again.
- **Copying into your own account** needs no server code. The client reads the shared sheet, makes a new local sheet from it with a new id, and it syncs like any other. Signed-out visitors can copy it into local storage the same way.

`anon` has no access to `sheets` or `sheet_shares`. The read goes through `private.get_shared_sheet`, the schema's only `SECURITY DEFINER` function, with a fixed `search_path`, the token as its only input, and a thin `public.get_shared_sheet` wrapper as the part the Data API serves. It deliberately has no `auth.uid()` check: the token is the credential.

Tokens are stored as plain text so the owner can show the link again later. Only the owner can read them.

A frozen "snapshot" link, one that keeps showing the sheet as it was when shared (useful for things like handing in work), is not built. It could be added later as a separate table holding a copy of the rows and its own token, without changing live links.

## Billing

Stripe is the source of truth; these tables are a read-only copy for the app. No card or payment-method data is stored.

1. Before the first checkout, the server creates the Stripe customer and inserts `billing_customers (user_id, stripe_customer_id)` with the secret key.
2. The webhook route verifies Stripe's signature, then for each `customer.subscription.*` event calls `rpc('apply_stripe_subscription_event', {...})` with the secret key: event id, type and `created`, customer id, subscription id, status, price id, the app's plan name (e.g. `pro`, taken from the price's lookup key or metadata), period end, and the cancel and trial fields.
3. The function records the event id and upserts the subscription in one transaction, and returns:
   - `applied`: written
   - `duplicate`: this event id was already handled; nothing changes
   - `stale`: a newer event was already applied (Stripe can deliver out of order); the subscription is left alone
   - `unknown_customer`: no user has that customer id, e.g. the account was deleted; nothing is recorded

   The route answers Stripe with 200 for all four. If the function throws, answer 500 so Stripe retries; the event id is not recorded in that case.

Users can `select` their own `billing_customers` and `billing_subscriptions` rows and nothing else. They have no insert, update or delete grant, and cannot execute the webhook function.

**Entitlement:** what a subscription gives its user is decided by its plan: see Plans. The app reads `rpc('my_plan')` and tests a feature column. A failed payment (`past_due`) drops the account to the next live subscription, or to `free`.

In recent Stripe API versions the period end is on the subscription item (`items.data[0].current_period_end`), not the subscription.

## Access rules

- RLS is on for every table. Every policy names its role (`to authenticated`) and compares the owner column to `(select auth.uid())`. Update policies have both `using` and `with check`.
- Grants are explicit, because new tables are no longer exposed to the Data API by default. Each migration first revokes everything from `anon`, `authenticated` and `service_role`, then grants exactly what is needed, so the result is the same whatever the project's default privileges are.
- `authenticated` on `sheets`: select; insert and update only on the client-owned columns (`id`, `name`, `rows`, the two client timestamps, `deleted_at`, `purged_at`). `owner_id`, `seq` and the server timestamps cannot be written, so a sheet cannot be reassigned. No delete.
- `authenticated` can read `plans` and its own billing rows, and write neither.
- `anon` can execute `get_shared_sheet` and nothing else.
- **Anonymous users store nothing.** People without a real account keep sheets on the device only. Anonymous sign-ins are off; if they are turned on, such a user has the `authenticated` role, so restrictive policies refuse insert and update on `sheets` and insert on `sheet_shares` when the token's `is_anonymous` claim is true (`private.is_anonymous()`), and `push_sheets` raises `anonymous users cannot sync` (SQLSTATE 28000) before doing anything.
- Functions are not executable by default. The first migration turns off Postgres's default `execute` grant to everyone for functions created by `postgres` (the role that runs migrations), so a function added to `private` later is callable by nobody until it is granted. Each function still revokes and grants explicitly.
- `service_role` (the secret key) bypasses RLS. It is only for the webhook route and account deletion; never ship it to the browser.
- The rules live in constraints, triggers and policies, not in the RPCs. `pull_sheets` and `push_sheets` run as the caller, so writing to the table directly with supabase-js is just as safe; the RPCs are there for batching and conflict reporting.

Indexes: `sheets (owner_id, seq)` serves the pull, the RLS filter, the owner foreign key and the per-account count. `sheet_shares` has unique indexes on `sheet_id` and `token` and an index on `owner_id`. `billing_subscriptions` has indexes on `user_id` and `plan`. A small partial index on `sheets (deleted_at)` covers only the trash, for the purge job.

## What the client does

What this schema needs from the app, and where each is done. The design is in [sync.md](sync.md).

- **Sheet ids are always UUIDs.** `makeSheetId` builds one from `crypto.getRandomValues` (or `Math.random`) when `crypto.randomUUID` is missing. Sheets saved before sync under another kind of id get a UUID when they are migrated (`migrateV1` in `lib/sync/saved.ts`).
- **Row ids are unchanged.** Numbers, unique within the sheet.
- **Per-sheet sync state** is kept with each sheet in local storage (`SheetRecord` in `lib/sync/record.ts`): the `seq` last in step with (the `base_seq`), the server's copy at that `seq` while the sheet differs from it (which is both the dirty flag and the base for merging), and the trashed state. Per account: the owner's user id and the pull cursor.
- **Deleting leaves a local tombstone** until it is pushed: the sheet goes to the trash (`deleted: true`), with an Undo toast in place of a confirmation. There is no trash view and no "delete for good" yet, so the client never pushes `purged`.
- **Timestamps** go out as ISO strings (`client_created_at`, `client_updated_at`) and come back as epoch milliseconds.
- **Empty sheets are not pushed.** A sheet nobody typed in stays local, and isn't saved to local storage either.
- **The limits are enforced where it is cheap:** ↵ adds no row past 500, and names stop at 120 characters. A sheet over a limit (an expression longer than 4,000 characters can still be typed or pasted) is not pushed and is marked "not saved" in the sidebar with the reason, as is one the server rejects.
- **First sign-in** asks before adding the device's sheets. They are pushed with `base_seq: null`, most recently changed first, 50 per call; `id_taken` gives the sheet a new id and pushes again; `sheet_limit_reached` keeps it local, marked.
- **Sign-out clears the local cache**, after a last push and a warning if anything is still unsent or was rejected.
- **Plan usage** from `my_plan` is shown in the account menu ("12 of 100 sheets · Free"). The last answer is kept in local storage until sign-out and shown at once while a newer one is fetched (`components/usePlan.ts`); it is for showing only. Nothing is gated on `ai_explanations` yet because the feature doesn't exist; `loadPlan` there returns the column for when it does.
- **Types:** `Database` is passed to every client. The generated type for `push_sheets` marks `error` and `sheet` as never null; `lib/supabase/syncTransport.ts` casts the result to a type where they can be.
- **A server-only client with the secret key**, for the webhook route, does not exist yet. Neither does the route.

Not done: a trash view, deleting for good from the app, realtime, and comparing the cursor with the oldest tombstone (not needed while tombstones are kept forever).

To regenerate types after a schema change: `supabase gen types --lang typescript > lib/supabase/database.types.ts`.

## Adding teams later

Nothing in the current design has to be undone:

1. Add `workspaces` and `workspace_members (workspace_id, user_id, role)`.
2. Add `sheets.workspace_id`, create a personal workspace per user, backfill, make it not null. `owner_id` stays as "created by".
3. Replace the three `sheets` policies: `workspace_id in (select workspace_id from workspace_members where user_id = (select auth.uid()))`, with role checks for writes.
4. Key the write lock and the pull on the workspace instead of the owner (the callers of `private.lock_owner` and one line in `pull_sheets`; the index becomes `(workspace_id, seq)`). A device then keeps one cursor per workspace.
5. `sheet_shares` and the billing tables get a `workspace_id` the same way; subscriptions gain a seat quantity, and the plan limit is counted per workspace.

Sheet ids, share tokens, `seq` and the push and pull contract stay as they are.

## Why migrations, not declarative schema files

The schema is written as ordinary migrations made with `supabase migration new`. The declarative workflow (`supabase/schemas/` plus a generated diff) is still a public alpha, and this schema depends on exact grants, revokes, cross-schema functions and triggers, which are what a diff tool is most likely to reorder or miss. With hand-written migrations, what was reviewed is what runs.

## Open questions

1. **Removing old tombstones.** Kept forever for now; see Trash and tombstones for what removing them takes.
2. **Anonymous sign-ins** are off. If turned on, anonymous users count as `authenticated`, but still cannot store or share sheets (see Access rules); letting them would mean dropping those policies and deciding their plan.
3. **Other Stripe events** (e.g. `customer.deleted`) have no idempotency helper; only subscription events are handled.
4. **Own pushes are downloaded again** on the next pull. For small sheets this is cheap. If it matters, the pull can be made to skip them.
5. **Failed scheduled runs.** Nothing alerts if the purge job fails; `cron.job_run_details` records each run.
