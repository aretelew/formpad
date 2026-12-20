-- Plans (what each one allows) and emptying the trash. See docs/database.md.

-- ── plans ────────────────────────────────────────────────────────────────────

-- One row per plan: its place in the order, its limits and its features.
-- Limits and prices are data: change a number, add a plan or retire one with
-- an UPDATE or INSERT (dashboard or secret key), no migration needed. A new
-- feature is a new column, added by the migration that ships the feature.
create table public.plans (
  -- 'free' is everyone without a live subscription. Other names match billing_subscriptions.plan.
  plan text primary key,
  -- Higher is the better plan. Decides which plan applies when an account has
  -- several live subscriptions, and what counts as an upgrade. 'free' is 0;
  -- leave gaps so a plan can be placed between two others.
  rank integer not null,
  -- Sheets an account may hold, counting the trash but not permanently deleted sheets.
  max_sheets integer not null,
  -- Feature: AI step-by-step explanations.
  ai_explanations boolean not null,
  -- False once a plan is retired: no longer offered to new customers, still
  -- honored for the subscribers who have it. Retire a plan; don't delete it.
  available boolean not null default true,
  updated_at timestamptz not null default now(),

  constraint plans_rank_key unique (rank),
  constraint plans_plan_length check (char_length(plan) between 1 and 64),
  constraint plans_rank_range check (rank >= 0),
  constraint plans_max_sheets_range check (max_sheets between 0 and 1000000)
);

comment on table public.plans is 'One row per plan: rank, limits and features. Read by the sheets write trigger and my_plan(). The ''free'' row must exist.';
comment on column public.plans.rank is 'Higher is the better plan; unique. With several live subscriptions the highest rank applies.';
comment on column public.plans.available is 'False = retired: not sold to new customers, still honored for existing subscribers.';

insert into public.plans (plan, rank, max_sheets, ai_explanations) values
  ('free', 0, 100, false),
  ('pro', 10, 2000, true);

-- A subscription can only name a plan that exists here. A webhook for a plan
-- nobody configured fails loudly (Stripe retries) instead of quietly treating a
-- paying user as free. Retired plans stay, so their subscriptions keep working.
alter table public.billing_subscriptions
  add constraint billing_subscriptions_plan_fkey
  foreign key (plan) references public.plans (plan) on update cascade on delete restrict;

create index billing_subscriptions_plan_idx on public.billing_subscriptions (plan);

alter table public.plans enable row level security;

revoke all on table public.plans from public, anon, authenticated, service_role;
grant select on table public.plans to authenticated;
grant select, insert, update, delete on table public.plans to service_role;

create policy "Signed-in users read plans"
  on public.plans for select
  to authenticated
  using (true);

-- The plan an account is on: the highest-ranked plan among its live
-- subscriptions (active or trialing), otherwise 'free'. A retired plan still
-- counts. Runs as the caller, who can only see their own subscriptions.
create function private.plan_for(p_user_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select b.plan
     from public.billing_subscriptions b
     join public.plans p on p.plan = b.plan
     where b.user_id = p_user_id
       and b.status in ('active', 'trialing')
     order by p.rank desc
     limit 1),
    'free');
$$;
revoke all on function private.plan_for(uuid) from public;
grant execute on function private.plan_for(uuid) to authenticated, service_role;

-- That plan's row: the one place to ask what an account is entitled to, for a
-- trigger, a policy or a limit. For example, in a policy:
--   (select (private.plan_row_for((select auth.uid()))).ai_explanations)
-- All columns are null if the plan has no row (only possible for a missing
-- 'free' row), so a feature test is not true and a limit must be checked for null.
create function private.plan_row_for(p_user_id uuid)
returns public.plans
language sql
stable
set search_path = ''
as $$
  select p from public.plans p where p.plan = private.plan_for(p_user_id);
$$;
revoke all on function private.plan_row_for(uuid) from public;
grant execute on function private.plan_row_for(uuid) to authenticated, service_role;

-- Refuses a new sheet once the account holds its plan's limit. Only creating
-- is checked: after a downgrade every existing sheet stays readable, editable
-- and restorable. Fires after sheets_before_write (triggers run in name
-- order), so the owner's lock is held and two inserts can't both slip under.
create function private.sheets_enforce_plan_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_plan public.plans := private.plan_row_for(new.owner_id);
  v_count integer;
begin
  if v_plan.plan is null then
    raise exception 'sheet_limit_unknown: no limits are set for the % plan', private.plan_for(new.owner_id)
      using errcode = 'check_violation', constraint = 'sheets_plan_limit';
  end if;

  select count(*) into v_count
  from public.sheets s
  where s.owner_id = new.owner_id and s.purged_at is null;

  if v_count >= v_plan.max_sheets then
    raise exception 'sheet_limit_reached: the % plan allows % sheets, including the trash', v_plan.plan, v_plan.max_sheets
      using errcode = 'check_violation', constraint = 'sheets_plan_limit';
  end if;
  return new;
end;
$$;
revoke all on function private.sheets_enforce_plan_limit() from public;

create trigger sheets_enforce_plan_limit
  before insert on public.sheets
  for each row
  when (new.purged_at is null)
  execute function private.sheets_enforce_plan_limit();

-- The signed-in user's plan: what it is, what it allows and what they use.
-- One row. This is the app's entitlement check: read a feature column
-- (ai_explanations) for a feature, compare rank for "at least this plan".
-- When a feature column is added to plans, add it here too.
create function public.my_plan()
returns table (plan text, rank integer, max_sheets integer, ai_explanations boolean, sheet_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.plan,
         p.rank,
         p.max_sheets,
         p.ai_explanations,
         (select count(*)::integer
          from public.sheets s
          where s.owner_id = (select auth.uid()) and s.purged_at is null)
  from public.plans p
  where p.plan = private.plan_for((select auth.uid()));
$$;

revoke all on function public.my_plan() from public, anon, authenticated, service_role;
grant execute on function public.my_plan() to authenticated;

-- ── emptying the trash ───────────────────────────────────────────────────────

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
    perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 0));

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
