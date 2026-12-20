-- Billing: the server writes, users only read their own, webhooks are idempotent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- ── the server (secret key) ──────────────────────────────────────────────────
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select lives_ok(
  $$insert into public.billing_customers (user_id, stripe_customer_id) values
      ('00000000-0000-0000-0000-00000000000a', 'cus_A'),
      ('00000000-0000-0000-0000-00000000000b', 'cus_B')$$,
  'the server links users to Stripe customers');

select is(
  public.apply_stripe_subscription_event(
    'evt_1', 'customer.subscription.created', '2026-06-01T00:00:00Z', 'cus_A',
    'sub_A1', 'active', 'price_pro_monthly', 'pro', '2026-07-01T00:00:00Z'),
  'applied', 'a subscription event is applied');

select is(
  public.apply_stripe_subscription_event(
    'evt_1', 'customer.subscription.created', '2026-06-01T00:00:00Z', 'cus_A',
    'sub_A1', 'canceled', 'price_pro_monthly', 'pro', '2026-07-01T00:00:00Z'),
  'duplicate', 'the same event id again does nothing');

select is(
  (select status from public.billing_subscriptions where stripe_subscription_id = 'sub_A1'),
  'active', 'the redelivered event changed nothing');

select is(
  public.apply_stripe_subscription_event(
    'evt_2', 'customer.subscription.updated', '2026-06-10T00:00:00Z', 'cus_A',
    'sub_A1', 'active', 'price_pro_monthly', 'pro', '2026-07-01T00:00:00Z', true),
  'applied', 'a newer event updates the subscription');

select is(
  public.apply_stripe_subscription_event(
    'evt_0', 'customer.subscription.updated', '2026-05-01T00:00:00Z', 'cus_A',
    'sub_A1', 'incomplete', 'price_pro_monthly', 'pro'),
  'stale', 'an older event arriving late is skipped');

select results_eq(
  $$select status, cancel_at_period_end from public.billing_subscriptions where stripe_subscription_id = 'sub_A1'$$,
  $$values ('active', true)$$,
  'the subscription holds the newest state');

select is(
  public.apply_stripe_subscription_event(
    'evt_3', 'customer.subscription.created', '2026-06-01T00:00:00Z', 'cus_nobody',
    'sub_X', 'active', 'price_pro_monthly', 'pro'),
  'unknown_customer', 'an event for an unknown customer writes nothing');

select is((select count(*) from private.stripe_events), 3::bigint, 'handled event ids are recorded once each');

select throws_ok(
  $$select public.apply_stripe_subscription_event(
      'evt_4', 'customer.subscription.updated', '2026-06-11T00:00:00Z', 'cus_A',
      'sub_A1', 'made_up', 'price_pro_monthly', 'pro')$$,
  '23514', null, 'an unknown status is rejected');

select is((select count(*) from private.stripe_events where id = 'evt_4'), 0::bigint,
  'and its event id is not recorded, so Stripe''s retry is processed');

select throws_ok(
  $$select public.apply_stripe_subscription_event(
      'evt_6', 'customer.subscription.updated', '2026-06-12T00:00:00Z', 'cus_A',
      'sub_A1', 'active', 'price_team', 'team')$$,
  '23503', null, 'a plan that has no row in plans is refused, loudly');

-- ── user A ───────────────────────────────────────────────────────────────────
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  'select stripe_subscription_id, plan from public.billing_subscriptions',
  $$values ('sub_A1', 'pro')$$, 'A reads its own subscription');

select results_eq(
  'select stripe_customer_id from public.billing_customers',
  array['cus_A'], 'A reads only its own customer id');

select results_eq('select plan, rank, ai_explanations from public.my_plan()', $$values ('pro', 10, true)$$,
  'A is on Pro, with its features');

select throws_ok(
  $$insert into public.billing_subscriptions (stripe_subscription_id, user_id, status, stripe_price_id, plan, last_event_at)
    values ('sub_fake', '00000000-0000-0000-0000-00000000000a', 'active', 'price_x', 'pro', now())$$,
  '42501', null, 'A cannot insert a subscription');

select throws_ok(
  $$update public.billing_subscriptions set current_period_end = '2099-01-01'$$,
  '42501', null, 'A cannot update a subscription');

select throws_ok('delete from public.billing_subscriptions', '42501', null, 'A cannot delete a subscription');

select throws_ok(
  $$update public.billing_customers set stripe_customer_id = 'cus_B'$$,
  '42501', null, 'A cannot change its Stripe customer');

select throws_ok(
  $$select public.apply_stripe_subscription_event(
      'evt_9', 'customer.subscription.created', now(), 'cus_A', 'sub_A9', 'active', 'price_x', 'pro')$$,
  '42501', null, 'A cannot call the webhook function');

select throws_ok('select 1 from private.stripe_events', '42501', null, 'A cannot read the event log');

-- ── user B, then signed out ──────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select is_empty('select 1 from public.billing_subscriptions', 'B cannot read A''s subscription');
select results_eq('select plan, rank, ai_explanations from public.my_plan()', $$values ('free', 0, false)$$,
  'B, with no subscription, is on the free plan');

reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.billing_subscriptions', '42501', null, 'anon cannot read billing');
select throws_ok('select * from public.my_plan()', '42501', null, 'anon cannot ask for an entitlement');

-- ── a payment fails ──────────────────────────────────────────────────────────
reset role;
set local role service_role;
select is(
  public.apply_stripe_subscription_event(
    'evt_7', 'customer.subscription.updated', '2026-07-01T00:00:00Z', 'cus_A',
    'sub_A1', 'past_due', 'price_pro_monthly', 'pro'),
  'applied', 'the subscription goes past_due');

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select results_eq('select plan, ai_explanations from public.my_plan()', $$values ('free', false)$$,
  'a past_due subscription falls back to free');

-- ── the subscription ends ────────────────────────────────────────────────────
reset role;
set local role service_role;
select public.apply_stripe_subscription_event(
  'evt_5', 'customer.subscription.deleted', '2026-08-01T00:00:00Z', 'cus_A',
  'sub_A1', 'canceled', 'price_pro_monthly', 'pro') as ended;

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select results_eq('select plan, ai_explanations from public.my_plan()', $$values ('free', false)$$,
  'and so does a canceled one');

select * from finish();
rollback;
