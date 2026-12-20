-- Sharing a sheet by link. See docs/database.md.
--
-- A row here is a live, read-only link to one sheet. Deleting the row revokes
-- the link. Anyone holding the token reads the sheet through
-- get_shared_sheet(); nobody but the owner can read this table or `sheets`.

create table public.sheet_shares (
  id uuid primary key default gen_random_uuid(),
  -- One link per sheet. Revoke and create again for a fresh token.
  sheet_id uuid not null unique references public.sheets (id) on delete cascade,
  -- The sheet's owner, repeated here so the policies need no join.
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 256 random bits from the server, base64url. Not derived from any id.
  token text not null unique
    default translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_'),
  created_at timestamptz not null default now(),

  constraint sheet_shares_token_length check (char_length(token) = 43)
);

comment on table public.sheet_shares is 'Read-only public links to sheets. A row is a live link; deleting it revokes the link.';

create index sheet_shares_owner_id_idx on public.sheet_shares (owner_id);

alter table public.sheet_shares enable row level security;

revoke all on table public.sheet_shares from public, anon, authenticated, service_role;

-- A client names the sheet and nothing else: the token and owner come from
-- the column defaults, so a client can neither pick a weak token nor change one.
grant select, delete on table public.sheet_shares to authenticated;
grant insert (sheet_id) on table public.sheet_shares to authenticated;
grant select, insert, update, delete on table public.sheet_shares to service_role;

create policy "Owners read their share links"
  on public.sheet_shares for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Owners share their own sheets"
  on public.sheet_shares for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.sheets s
      where s.id = sheet_id
        and s.owner_id = (select auth.uid())
        and s.deleted_at is null
    )
  );

-- As for sheets: no share links for anonymous users, should anonymous sign-ins ever be turned on.
create policy "Anonymous users cannot share sheets"
  on public.sheet_shares as restrictive for insert
  to authenticated
  with check ((((select auth.jwt()) ->> 'is_anonymous')::boolean) is not true);

create policy "Owners revoke their share links"
  on public.sheet_shares for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- A sheet deleted for good loses its link for good: the token must not come
-- back to life. (A sheet in the trash keeps its row; the link just opens
-- nothing until the sheet is restored.) Runs as whoever purged: the owner, who
-- may delete their own links, or the scheduled job.
create function private.sheets_drop_share_on_purge()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.sheet_shares sh where sh.sheet_id = new.id;
  return null;
end;
$$;
revoke all on function private.sheets_drop_share_on_purge() from public;

create trigger sheets_drop_share_on_purge
  after insert or update on public.sheets
  for each row
  when (new.purged_at is not null)
  execute function private.sheets_drop_share_on_purge();

-- The one path by which someone who is not the owner reads a sheet. It has to
-- run with the definer's rights (the caller has none on either table), so it
-- lives in `private`, takes only the token, and returns only the sheet's
-- content: no ids, no owner. There is no auth.uid() check on purpose: the
-- token is the credential, and signed-out visitors are allowed.
create function private.get_shared_sheet(p_token text)
returns table (name text, rows jsonb, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.name, s.rows, s.client_updated_at
  from public.sheet_shares sh
  join public.sheets s on s.id = sh.sheet_id
  where sh.token = p_token
    and char_length(p_token) = 43
    and s.deleted_at is null;
$$;

grant usage on schema private to anon;
revoke all on function private.get_shared_sheet(text) from public;
grant execute on function private.get_shared_sheet(text) to anon, authenticated, service_role;

-- What the Data API serves: rpc('get_shared_sheet', { p_token }). No rows
-- means no such link, a revoked link, or a sheet in the trash.
create function public.get_shared_sheet(p_token text)
returns table (name text, rows jsonb, updated_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.name, g.rows, g.updated_at from private.get_shared_sheet(p_token) as g;
$$;

revoke all on function public.get_shared_sheet(text) from public, anon, authenticated, service_role;
grant execute on function public.get_shared_sheet(text) to anon, authenticated, service_role;
