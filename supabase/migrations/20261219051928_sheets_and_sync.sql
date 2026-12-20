-- Sheets and cloud sync. See docs/database.md for the design.
--
-- One row per sheet; the sheet's expressions are one JSON document in `rows`.
-- Every write stamps `seq`, a server-issued number that is both the sync
-- cursor (pull everything with seq > cursor) and the sheet's revision (push
-- only applies when the client's base_seq still matches).

-- ── private: helpers the Data API never serves ───────────────────────────────

create schema if not exists private;
revoke all on schema private from public;
-- Functions are executable by everyone (PUBLIC) unless that is revoked, and
-- anon gets USAGE on this schema in the next migration. So a function added
-- here later, without its own revoke, would be callable by anon. Turn the
-- default off for functions made by the role that runs migrations (postgres).
-- This has to be the global default: Postgres ignores a per-schema
-- ("in schema private") revoke of a privilege that the global default grants.
-- In public nothing changes for anon, authenticated and service_role, which
-- Supabase's own per-schema defaults grant by name; every function in these
-- migrations revokes and grants explicitly anyway, and keeps doing so.
alter default privileges for role postgres revoke execute on functions from public;
-- Signed-in users reach a few things here, all through public tables,
-- policies or functions: the rows validator, the seq sequence, the helpers
-- below, the plan helpers (billing migration) and the shared-sheet reader
-- (next migration). Nothing in this schema is served by the Data API.
grant usage on schema private to authenticated, service_role;

create sequence private.sheets_seq as bigint;
revoke all on sequence private.sheets_seq from public;
grant usage on sequence private.sheets_seq to authenticated, service_role;

-- What a sheet's `rows` document may hold: objects shaped like the app's Row
-- ({ id: number, latex: string, committed: boolean }), ids unique in the sheet.
-- Unknown keys are allowed so a newer client can add fields.
create function private.sheet_rows_valid(p_rows jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    -- "is true": a missing key makes the test null, which must fail, not pass.
    bool_and((
      jsonb_typeof(e) = 'object'
      and jsonb_typeof(e -> 'id') = 'number'
      and jsonb_typeof(e -> 'latex') = 'string'
      and char_length(e ->> 'latex') <= 4000
      and jsonb_typeof(e -> 'committed') = 'boolean'
    ) is true)
    and count(distinct e -> 'id') = count(*),
    true)
  from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) as e;
$$;
revoke all on function private.sheet_rows_valid(jsonb) from public;
grant execute on function private.sheet_rows_valid(jsonb) to authenticated, service_role;

-- The owner's write lock, held until commit. Every writer of an owner's sheets
-- must take it: the write trigger, push_sheets() and the trash purge all do,
-- through this one function, so they all lock the same key. With it, an
-- owner's seq values become visible in increasing order, so a sync reader at
-- cursor N can never later find a change numbered below N that it missed.
-- Called by functions that run as the caller, hence the grants.
create function private.lock_owner(p_owner uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(p_owner::text, 0));
$$;
revoke all on function private.lock_owner(uuid) from public;
grant execute on function private.lock_owner(uuid) to authenticated, service_role;

-- True for a user from an anonymous sign-in. A token with no is_anonymous
-- claim is a normal user. Policies call it as (select private.is_anonymous()),
-- so it is evaluated once per statement, not per row.
create function private.is_anonymous()
returns boolean
language sql
stable
set search_path = ''
as $$
  select (auth.jwt() ->> 'is_anonymous')::boolean is true;
$$;
revoke all on function private.is_anonymous() from public;
grant execute on function private.is_anonymous() to authenticated;

-- ── sheets ───────────────────────────────────────────────────────────────────

create table public.sheets (
  -- Made by the client (a sheet exists offline before it is ever pushed).
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- null until the user renames the sheet; the app then shows the first expression.
  name text,
  rows jsonb not null default '[]'::jsonb,
  -- The client's clock, kept as data: the app orders and groups its list by these.
  client_created_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  -- The server's clock and counter, set by trigger. Never taken from the client.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null,
  -- In the trash. The row and its content stay, so it can be restored.
  deleted_at timestamptz,
  -- Deleted for good: content erased, row kept as a tombstone so other devices learn of it.
  purged_at timestamptz,

  constraint sheets_name_length check (name is null or (char_length(name) between 1 and 120 and btrim(name) <> '')),
  constraint sheets_rows_is_array check (jsonb_typeof(rows) = 'array'),
  constraint sheets_rows_count check (case when jsonb_typeof(rows) = 'array' then jsonb_array_length(rows) <= 500 else false end),
  constraint sheets_rows_bytes check (octet_length(rows::text) <= 262144),
  constraint sheets_rows_shape check (private.sheet_rows_valid(rows)),
  constraint sheets_purged_is_empty check (purged_at is null or (deleted_at is not null and name is null and rows = '[]'::jsonb))
);

comment on table public.sheets is 'A user''s calculator sheets. One owner per sheet; rows is the whole sheet as one JSON document.';
comment on column public.sheets.seq is 'Server-issued on every write, increasing per owner in commit order. The sync cursor and the sheet''s revision.';

-- Serves the sync pull (owner_id = me and seq > cursor order by seq), the RLS
-- filter, the owner foreign key and the per-owner count.
create index sheets_owner_seq_idx on public.sheets (owner_id, seq);

-- Stamps the server-managed columns and holds the rules a client can't be
-- trusted with. Runs as the caller: it needs no rights the caller lacks.
create function private.sheets_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- One writer per owner at a time, until commit.
  perform private.lock_owner(new.owner_id);

  if tg_op = 'INSERT' then
    new.created_at := now();
    if new.deleted_at is not null then new.deleted_at := now(); end if;
  else
    if old.purged_at is not null then
      raise exception 'sheet % was permanently deleted', old.id
        using errcode = 'check_violation', constraint = 'sheets_purged_is_final';
    end if;
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
    new.client_created_at := old.client_created_at;
    -- Server time of the move to the trash, whatever the client sent.
    if new.deleted_at is not null then new.deleted_at := coalesce(old.deleted_at, now()); end if;
  end if;

  if new.purged_at is not null then
    new.purged_at := now();
    new.deleted_at := coalesce(new.deleted_at, now());
    new.name := null;
    new.rows := '[]'::jsonb;
  end if;

  new.updated_at := now();
  new.seq := nextval('private.sheets_seq');
  return new;
end;
$$;
revoke all on function private.sheets_before_write() from public;

create trigger sheets_before_write
  before insert or update on public.sheets
  for each row execute function private.sheets_before_write();

-- A signed-in user only ever writes their own sheets, so their lock can be
-- taken once per statement, before any row is locked. Every writer then takes
-- "owner lock, then row locks" in that order, and a direct update can't
-- deadlock with a push_sheets() call from the same account.
create function private.sheets_lock_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    perform private.lock_owner(v_uid);
  end if;
  return null;
end;
$$;
revoke all on function private.sheets_lock_owner() from public;

create trigger sheets_lock_owner
  before insert or update on public.sheets
  for each statement execute function private.sheets_lock_owner();

-- ── access ───────────────────────────────────────────────────────────────────

alter table public.sheets enable row level security;

-- Start from nothing, whatever the project's default privileges are.
revoke all on table public.sheets from public, anon, authenticated, service_role;

-- Only the columns a client owns. owner_id, seq and the server timestamps are
-- not writable at all; there is no DELETE: deleting is an update (trash, purge).
grant select on table public.sheets to authenticated;
grant insert (id, name, rows, client_created_at, client_updated_at, deleted_at, purged_at) on table public.sheets to authenticated;
grant update (name, rows, client_updated_at, deleted_at, purged_at) on table public.sheets to authenticated;
grant select, insert, update, delete on table public.sheets to service_role;

create policy "Owners read their sheets"
  on public.sheets for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Owners create their sheets"
  on public.sheets for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners change their sheets"
  on public.sheets for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- People without a real account keep sheets on the device only. Anonymous
-- sign-ins are off; if they are ever turned on, an anonymous user has the
-- `authenticated` role, so the owner policies above would let them store
-- sheets. These restrictive policies are and-ed with those and refuse it.
-- A token with no is_anonymous claim is a normal user. Reading is left
-- alone: an anonymous user owns no sheets.
create policy "Anonymous users cannot create sheets"
  on public.sheets as restrictive for insert
  to authenticated
  with check ((select private.is_anonymous()) is not true);

create policy "Anonymous users cannot change sheets"
  on public.sheets as restrictive for update
  to authenticated
  using ((select private.is_anonymous()) is not true)
  with check ((select private.is_anonymous()) is not true);

-- ── sync ─────────────────────────────────────────────────────────────────────

-- Changes since a cursor, oldest first, tombstones included. The new cursor
-- is the seq of the last row returned; fewer rows than the limit means caught up.
create function public.pull_sheets(p_since bigint default 0, p_limit integer default 100)
returns setof public.sheets
language sql
stable
security invoker
set search_path = ''
as $$
  select s.*
  from public.sheets s
  where s.owner_id = (select auth.uid())
    and s.seq > coalesce(p_since, 0)
  order by s.seq
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

-- Applies a batch of local changes, each on its own: one bad change never
-- blocks the rest. p_changes is an array of
--   { id, base_seq, name, rows, client_created_at, client_updated_at, deleted, purged }
-- where base_seq is the seq the client last saw for that sheet (null: new).
-- Each change comes back with a status:
--   applied    written; `sheet` is the new server row
--   unchanged  the server already holds exactly this (a retry); nothing written
--   conflict   the sheet changed since base_seq; `sheet` is the server's row, nothing written
--   missing    base_seq given but no such sheet; nothing written
--   id_taken   the id belongs to someone else; push again under a new id
--   rejected   breaks a size limit or the plan's sheet limit (billing migration); `error` says which
create function public.push_sheets(p_changes jsonb)
returns table (sheet_id uuid, status text, error text, sheet public.sheets)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_change jsonb;
  v_base bigint;
  v_name text;
  v_rows jsonb;
  v_deleted boolean;
  v_purged boolean;
  v_updated timestamptz;
  v_cur public.sheets;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  -- Refused here, for the whole call, instead of by the sheets policy halfway through.
  if private.is_anonymous() then
    raise exception 'anonymous users cannot sync' using errcode = '28000';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'p_changes must be a JSON array' using errcode = '22023';
  end if;
  -- Each change below runs in its own subtransaction (the begin/exception
  -- block). A backend caches 64 subtransaction ids; past that every snapshot
  -- check goes to disk, for this session and those waiting on it. 50 stays under.
  if jsonb_array_length(p_changes) > 50 then
    raise exception 'at most 50 changes per call' using errcode = '22023';
  end if;

  -- The same lock the trigger takes, taken before any row lock so two pushes
  -- from one account queue up instead of deadlocking.
  perform private.lock_owner(v_uid);

  for v_change in select c.value from jsonb_array_elements(p_changes) as c loop
    sheet_id := (v_change ->> 'id')::uuid;
    v_base := (v_change ->> 'base_seq')::bigint;
    v_name := v_change ->> 'name';
    v_rows := coalesce(v_change -> 'rows', '[]'::jsonb);
    v_deleted := coalesce((v_change ->> 'deleted')::boolean, false);
    v_purged := coalesce((v_change ->> 'purged')::boolean, false);
    v_updated := coalesce((v_change ->> 'client_updated_at')::timestamptz, now());
    status := null;
    error := null;
    sheet := null;

    begin
      select s.* into v_cur from public.sheets s where s.id = sheet_id for update;

      if not found then
        if v_base is not null then
          status := 'missing';
        else
          insert into public.sheets as s (id, name, rows, client_created_at, client_updated_at, deleted_at, purged_at)
          values (
            sheet_id, v_name, v_rows,
            coalesce((v_change ->> 'client_created_at')::timestamptz, v_updated), v_updated,
            case when v_deleted or v_purged then now() end,
            case when v_purged then now() end)
          returning s.* into v_cur;
          status := 'applied';
          sheet := v_cur;
        end if;

      elsif (v_purged and v_cur.purged_at is not null)
        or (not v_purged
            and v_cur.purged_at is null
            and v_cur.name is not distinct from v_name
            and v_cur.rows = v_rows
            and (v_cur.deleted_at is not null) = v_deleted
            and v_cur.client_updated_at = v_updated) then
        status := 'unchanged';
        sheet := v_cur;

      elsif v_base is distinct from v_cur.seq or v_cur.purged_at is not null then
        status := 'conflict';
        sheet := v_cur;

      else
        update public.sheets as s
        set name = v_name,
            rows = v_rows,
            client_updated_at = v_updated,
            deleted_at = case when v_deleted or v_purged then now() end,
            purged_at = case when v_purged then now() end
        where s.id = sheet_id
        returning s.* into v_cur;
        status := 'applied';
        sheet := v_cur;
      end if;
    exception
      when unique_violation then
        -- The id exists but this user can't see it: it is someone else's.
        status := 'id_taken';
        sheet := null;
      when check_violation or not_null_violation then
        status := 'rejected';
        error := sqlerrm;
        sheet := null;
    end;

    return next;
  end loop;
end;
$$;

revoke all on function public.pull_sheets(bigint, integer) from public, anon, authenticated, service_role;
revoke all on function public.push_sheets(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.pull_sheets(bigint, integer) to authenticated;
grant execute on function public.push_sheets(jsonb) to authenticated;
