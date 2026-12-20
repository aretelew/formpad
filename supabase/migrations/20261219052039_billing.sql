-- Billing: a mirror of what the app needs from Stripe. See docs/database.md.
--
-- Stripe is the source of truth. Only the server writes here (the webhook
-- route, with the secret key, as service_role). Users read their own rows.
-- No card or payment-method data is stored.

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
  -- Must be a row of public.plans (the foreign key is added with that table).
  plan text not null,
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

-- What a subscription entitles its user to is decided by its plan, in the next
-- migration (public.plans, public.my_plan()). Only a paid-up or trialing
-- subscription counts there; past_due (a failed payment Stripe is still
-- retrying) does not.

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
