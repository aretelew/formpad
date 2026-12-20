-- Emptying the trash. See docs/database.md.

-- Finds sheets whose time in the trash is up. Small: it holds only trashed sheets.
create index sheets_trash_idx on public.sheets (deleted_at)
  where deleted_at is not null and purged_at is null;

-- Permanently deletes sheets that have been in the trash longer than
-- p_older_than, oldest first, about p_limit per call. It purges the same way a
-- user does (set purged_at), so the write trigger erases the content, issues a
-- new seq (other devices pull the tombstone) and the share link is dropped.
-- Safe to run again at any time: purged sheets are skipped. Returns how many
-- it purged. Owner by owner, taking each owner's write lock before touching
-- their rows, the same order every other writer uses.
create function private.purge_expired_trash(p_limit integer default 1000, p_older_than interval default interval '30 days')
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_cutoff timestamptz := now() - p_older_than;
  v_owner uuid;
  v_purged integer;
  v_total integer := 0;
begin
  for v_owner in
    select e.owner_id
    from (
      select s.owner_id, s.deleted_at
      from public.sheets s
      where s.deleted_at < v_cutoff and s.purged_at is null
      order by s.deleted_at
      limit greatest(p_limit, 1)
    ) e
    group by e.owner_id
    order by min(e.deleted_at)
  loop
    perform private.lock_owner(v_owner);

    update public.sheets s
    set purged_at = now()
    where s.owner_id = v_owner
      and s.deleted_at < v_cutoff
      and s.purged_at is null;
    get diagnostics v_purged = row_count;

    v_total := v_total + v_purged;
    exit when v_total >= p_limit;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.purge_expired_trash(integer, interval) from public;

-- Run it every 15 minutes. Scheduling under the same name again replaces the job.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('purge-expired-trash', '*/15 * * * *', 'select private.purge_expired_trash()');
