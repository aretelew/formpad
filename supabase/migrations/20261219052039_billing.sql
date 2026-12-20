-- Plans and billing. See docs/database.md.
--
-- A plan says what an account may do; a Stripe subscription puts an account on
-- a plan. Stripe is the source of truth for subscriptions: the billing tables
-- mirror what the app needs from it. Only the server writes here (the webhook
-- route, with the secret key, as service_role). Users read plans and their own
-- billing rows. No card or payment-method data is stored.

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

alter table public.plans enable row level security;

revoke all on table public.plans from public, anon, authenticated, service_role;
grant select on table public.plans to authenticated;
grant select, insert, update, delete on table public.plans to service_role;

create policy "Signed-in users read plans"
  on public.plans for select
  to authenticated
  using (true);

-- ── the Stripe mirror ────────────────────────────────────────────────────────

-- Which Stripe customer a user is. Written when the server creates the
-- customer, before the first checkout.
create table public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now(),

  constraint billing_customers_id_format check (stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,250}$')
);

create table public.billing_subscriptions (
  stripe_subscription_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Stripe's subscription.status, as is.
  status text not null,
  stripe_price_id text not null,
  -- The app's name for what the price buys (from the price's lookup key or metadata), e.g. 'pro'.
  -- A subscription can only name a plan that exists. A webhook for a plan
  -- nobody configured fails loudly (Stripe retries) instead of quietly treating a
  -- paying user as free. Retired plans stay, so their subscriptions keep working.
  plan text not null references public.plans (plan) on update cascade on delete restrict,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancel_at timestamptz,
  canceled_at timestamptz,
  trial_end timestamptz,
  -- Stripe's `created` of the newest event applied, so an older event arriving late is skipped.
  last_event_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint billing_subscriptions_id_format check (stripe_subscription_id ~ '^sub_[A-Za-z0-9]{1,250}$'),
  constraint billing_subscriptions_status check (status in (
    'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  constraint billing_subscriptions_price_length check (char_length(stripe_price_id) between 1 and 255),
  constraint billing_subscriptions_plan_length check (char_length(plan) between 1 and 64)
);

comment on table public.billing_customers is 'User to Stripe customer. Server-written.';
comment on table public.billing_subscriptions is 'Mirror of Stripe subscriptions, written only by the webhook route.';

create index billing_subscriptions_user_id_idx on public.billing_subscriptions (user_id);
create index billing_subscriptions_plan_idx on public.billing_subscriptions (plan);

-- Stripe event ids already handled, so a redelivered webhook does nothing.
-- In `private`: only the server ever needs it.
create table private.stripe_events (
  id text primary key,
  type text not null,
  stripe_created_at timestamptz not null,
  processed_at timestamptz not null default now(),

  constraint stripe_events_id_length check (char_length(id) between 1 and 255),
  constraint stripe_events_type_length check (char_length(type) between 1 and 255)
);

alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table private.stripe_events enable row level security;

revoke all on table public.billing_customers from public, anon, authenticated, service_role;
revoke all on table public.billing_subscriptions from public, anon, authenticated, service_role;
revoke all on table private.stripe_events from public, anon, authenticated, service_role;

grant select on table public.billing_customers to authenticated;
grant select on table public.billing_subscriptions to authenticated;
grant select, insert, update, delete on table public.billing_customers to service_role;
grant select, insert, update, delete on table public.billing_subscriptions to service_role;
grant select, insert, delete on table private.stripe_events to service_role;

-- Read-only for users: there are no insert, update or delete policies (or grants).
create policy "Users read their Stripe customer"
  on public.billing_customers for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Users read their subscriptions"
  on public.billing_subscriptions for select
  to authenticated
  using (user_id = (select auth.uid()));

-- ── what an account is entitled to ───────────────────────────────────────────

-- What a subscription entitles its user to is decided by its plan. Only a
-- paid-up or trialing subscription counts; past_due (a failed payment Stripe
-- is still retrying) does not.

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

-- How many sheets an account holds toward its plan's limit: every sheet not
-- permanently deleted, the trash included. Runs as the caller, who can only
-- see (so only count) their own sheets.
create function private.live_sheet_count(p_owner uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from public.sheets s
  where s.owner_id = p_owner and s.purged_at is null;
$$;
revoke all on function private.live_sheet_count(uuid) from public;
grant execute on function private.live_sheet_count(uuid) to authenticated, service_role;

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
begin
  if v_plan.plan is null then
    raise exception 'sheet_limit_unknown: no limits are set for the % plan', private.plan_for(new.owner_id)
      using errcode = 'check_violation', constraint = 'sheets_plan_limit';
  end if;

  if private.live_sheet_count(new.owner_id) >= v_plan.max_sheets then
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
         private.live_sheet_count((select auth.uid()))
  from public.plans p
  where p.plan = private.plan_for((select auth.uid()));
$$;

revoke all on function public.my_plan() from public, anon, authenticated, service_role;
grant execute on function public.my_plan() to authenticated;

-- ── the Stripe webhook ───────────────────────────────────────────────────────

-- The webhook route calls this once per customer.subscription.* event, with
-- the secret key. Recording the event id and writing the subscription happen
-- in one transaction, so a crash can't leave an event marked done but unapplied.
-- Returns:
--   applied           subscription written
--   duplicate         this event id was already handled; nothing written
--   stale             a newer event was already applied; event recorded, subscription untouched
--   unknown_customer  no user has this Stripe customer (e.g. the account was deleted); nothing written
create function public.apply_stripe_subscription_event(
  p_event_id text,
  p_event_type text,
  p_event_created timestamptz,
  p_customer_id text,
  p_subscription_id text,
  p_status text,
  p_price_id text,
  p_plan text,
  p_current_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false,
  p_cancel_at timestamptz default null,
  p_canceled_at timestamptz default null,
  p_trial_end timestamptz default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_written integer;
begin
  select c.user_id into v_user_id
  from public.billing_customers c
  where c.stripe_customer_id = p_customer_id;
  if not found then
    return 'unknown_customer';
  end if;

  insert into private.stripe_events (id, type, stripe_created_at)
  values (p_event_id, p_event_type, p_event_created)
  on conflict (id) do nothing;
  get diagnostics v_written = row_count;
  if v_written = 0 then
    return 'duplicate';
  end if;

  insert into public.billing_subscriptions as b (
    stripe_subscription_id, user_id, status, stripe_price_id, plan, current_period_end,
    cancel_at_period_end, cancel_at, canceled_at, trial_end, last_event_at)
  values (
    p_subscription_id, v_user_id, p_status, p_price_id, p_plan, p_current_period_end,
    coalesce(p_cancel_at_period_end, false), p_cancel_at, p_canceled_at, p_trial_end, p_event_created)
  on conflict (stripe_subscription_id) do update
  set user_id = excluded.user_id,
      status = excluded.status,
      stripe_price_id = excluded.stripe_price_id,
      plan = excluded.plan,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      cancel_at = excluded.cancel_at,
      canceled_at = excluded.canceled_at,
      trial_end = excluded.trial_end,
      last_event_at = excluded.last_event_at,
      updated_at = now()
  where b.last_event_at <= excluded.last_event_at;
  get diagnostics v_written = row_count;

  return case when v_written = 0 then 'stale' else 'applied' end;
end;
$$;

revoke all on function public.apply_stripe_subscription_event(
  text, text, timestamptz, text, text, text, text, text, timestamptz, boolean, timestamptz, timestamptz, timestamptz
) from public, anon, authenticated, service_role;
grant execute on function public.apply_stripe_subscription_event(
  text, text, timestamptz, text, text, text, text, text, timestamptz, boolean, timestamptz, timestamptz, timestamptz
) to service_role;
