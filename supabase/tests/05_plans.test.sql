-- The plan decides how many sheets an account may hold and which features it has.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.billing_customers (user_id, stripe_customer_id) values
  ('00000000-0000-0000-0000-00000000000b', 'cus_B');

select results_eq(
  'select plan, rank, max_sheets, ai_explanations, available from public.plans order by rank',
  $$values ('free', 0, 100, false, true), ('pro', 10, 2000, true, true)$$,
  'the shipped plans: free (100 sheets) and pro (2000 sheets, AI explanations)');

-- Small numbers for the test. Changing a row is all it takes.
update public.plans set max_sheets = 3 where plan = 'free';
update public.plans set max_sheets = 5 where plan = 'pro';

-- A sheet to push: pg_temp.new_sheet(n) for user A, ('b', n) for B.
create function pg_temp.change(p_id text, p_base bigint default null, p_name text default 'Sheet') returns jsonb
language sql as $$ select jsonb_build_array(jsonb_build_object('id', p_id, 'base_seq', p_base, 'name', p_name, 'rows', '[]'::jsonb)) $$;
-- Functions made by postgres are not executable by others by default (first migration), test helpers included.
grant execute on function pg_temp.change(text, bigint, text) to authenticated;

-- ── A, on the free plan ──────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq('select * from public.my_plan()', $$values ('free', 0, 3, false, 0)$$,
  'a new account is on the free plan and uses nothing');

select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000001') || pg_temp.change('a0000000-0000-0000-0000-000000000002') || pg_temp.change('a0000000-0000-0000-0000-000000000003'))$$,
  array['applied', 'applied', 'applied'], 'a free user creates sheets up to the limit');

select results_eq(
  $$select status, error like 'sheet_limit_reached: the free plan allows 3 sheets%' from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000004'))$$,
  $$values ('rejected', true)$$,
  'the next sheet is rejected with a clear error');

select throws_ok(
  $$insert into public.sheets (id) values ('a0000000-0000-0000-0000-000000000004')$$,
  '23514', null, 'a direct insert is refused the same way');

select results_eq('select * from public.my_plan()', $$values ('free', 0, 3, false, 3)$$, 'usage is reported');

select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000001',
      (select seq from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'), 'Edited'))$$,
  array['applied'], 'at the limit, existing sheets can still be edited');

-- Trash counts; deleting for good frees the room.
update public.sheets set deleted_at = now() where id = 'a0000000-0000-0000-0000-000000000003';
select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000004'))$$,
  array['rejected'], 'a sheet in the trash still counts');

update public.sheets set purged_at = now() where id = 'a0000000-0000-0000-0000-000000000003';
select results_eq('select * from public.my_plan()', $$values ('free', 0, 3, false, 2)$$, 'a permanently deleted sheet does not count');
select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000004'))$$,
  array['applied'], 'so a new sheet fits again');

select throws_ok($$update public.plans set max_sheets = 999999$$, '42501', null, 'a user cannot change the limits');
select throws_ok($$insert into public.plans (plan, rank, max_sheets, ai_explanations) values ('mine', 99, 999999, true)$$,
  '42501', null, 'nor add a plan');
select throws_ok($$update public.plans set ai_explanations = true where plan = 'free'$$, '42501', null, 'nor switch a feature on');

-- ── B subscribes to Pro ──────────────────────────────────────────────────────
reset role;
set local role service_role;
select public.apply_stripe_subscription_event(
  'evt_b1', 'customer.subscription.created', '2026-06-01T00:00:00Z', 'cus_B',
  'sub_B1', 'trialing', 'price_pro_monthly', 'pro') as subscribed;

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq('select * from public.my_plan()', $$values ('pro', 10, 5, true, 0)$$, 'a trialing subscriber is on the pro plan');

select results_eq(
  $$select status from public.push_sheets(
      pg_temp.change('b0000000-0000-0000-0000-000000000001') || pg_temp.change('b0000000-0000-0000-0000-000000000002') ||
      pg_temp.change('b0000000-0000-0000-0000-000000000003') || pg_temp.change('b0000000-0000-0000-0000-000000000004') ||
      pg_temp.change('b0000000-0000-0000-0000-000000000005') || pg_temp.change('b0000000-0000-0000-0000-000000000006'))$$,
  array['applied', 'applied', 'applied', 'applied', 'applied', 'rejected'],
  'a Pro user passes the free limit and stops at the pro limit');

-- ── B's payment fails: back to free, over the limit ──────────────────────────
reset role;
set local role service_role;
select public.apply_stripe_subscription_event(
  'evt_b2', 'customer.subscription.updated', '2026-07-01T00:00:00Z', 'cus_B',
  'sub_B1', 'past_due', 'price_pro_monthly', 'pro') as failed;

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq('select * from public.my_plan()', $$values ('free', 0, 3, false, 5)$$,
  'a past_due subscriber is on the free plan, and may be over its limit');

select is((select count(*) from public.pull_sheets(0)), 5::bigint, 'after a downgrade every sheet is still readable');

select results_eq(
  $$select status from public.push_sheets(pg_temp.change('b0000000-0000-0000-0000-000000000001',
      (select seq from public.sheets where id = 'b0000000-0000-0000-0000-000000000001'), 'Still mine'))$$,
  array['applied'], 'and still editable');

update public.sheets set deleted_at = now() where id = 'b0000000-0000-0000-0000-000000000002';
select lives_ok(
  $$update public.sheets set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000002'$$,
  'and can be trashed and restored');

select results_eq(
  $$select status, error like 'sheet_limit_reached: the free plan%' from public.push_sheets(pg_temp.change('b0000000-0000-0000-0000-000000000007'))$$,
  $$values ('rejected', true)$$, 'but a new sheet is rejected');

-- ── more than one plan ───────────────────────────────────────────────────────
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
insert into public.billing_customers (user_id, stripe_customer_id) values
  ('00000000-0000-0000-0000-00000000000c', 'cus_C'),
  ('00000000-0000-0000-0000-00000000000d', 'cus_D');

set local role service_role;
select throws_ok(
  $$insert into public.plans (plan, rank, max_sheets, ai_explanations) values ('twin', 10, 1, false)$$,
  '23505', null, 'two plans cannot share a rank');
select throws_ok(
  $$insert into public.plans (plan, rank, max_sheets, ai_explanations) values ('below', -1, 1, false)$$,
  '23514', null, 'nor rank below free');

-- 'bulk' sits between free and pro (the gap in the ranks is for this): more
-- sheets than pro, but no AI. 'legacy' is retired.
select lives_ok(
  $$insert into public.plans (plan, rank, max_sheets, ai_explanations, available) values
      ('bulk', 5, 50, false, true),
      ('legacy', 7, 4, true, false)$$,
  'the server adds plans with an insert');

select public.apply_stripe_subscription_event(
  'evt_c1', 'customer.subscription.created', '2026-06-01T00:00:00Z', 'cus_C',
  'sub_C1', 'active', 'price_bulk', 'bulk') as bulk;
select public.apply_stripe_subscription_event(
  'evt_c2', 'customer.subscription.created', '2026-06-02T00:00:00Z', 'cus_C',
  'sub_C2', 'trialing', 'price_pro_monthly', 'pro') as pro;
select is(
  public.apply_stripe_subscription_event(
    'evt_d1', 'customer.subscription.updated', '2026-06-01T00:00:00Z', 'cus_D',
    'sub_D1', 'active', 'price_legacy', 'legacy'),
  'applied', 'a subscription to a retired plan is still written');

select is(private.plan_for('00000000-0000-0000-0000-00000000000c'), 'pro',
  'the server can ask which plan any account is on');
select ok((private.plan_row_for('00000000-0000-0000-0000-00000000000c')).ai_explanations,
  'and what that plan entitles it to');

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';

select results_eq('select * from public.my_plan()', $$values ('pro', 10, 5, true, 0)$$,
  'with two live subscriptions the higher rank wins, even though the other allows more sheets');
select ok((private.plan_row_for((select auth.uid()))).ai_explanations,
  'the entitlement helper agrees, as a policy would call it');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
select results_eq('select * from public.my_plan()', $$values ('legacy', 7, 4, true, 0)$$,
  'a retired plan still applies to its subscriber');
select results_eq(
  $$select status from public.push_sheets(
      pg_temp.change('d0000000-0000-0000-0000-000000000001') || pg_temp.change('d0000000-0000-0000-0000-000000000002') ||
      pg_temp.change('d0000000-0000-0000-0000-000000000003') || pg_temp.change('d0000000-0000-0000-0000-000000000004') ||
      pg_temp.change('d0000000-0000-0000-0000-000000000005'))$$,
  array['applied', 'applied', 'applied', 'applied', 'rejected'],
  'with its own limit');

-- C's pro trial ends unpaid: the remaining live subscription decides.
reset role;
set local role service_role;
select public.apply_stripe_subscription_event(
  'evt_c3', 'customer.subscription.updated', '2026-07-01T00:00:00Z', 'cus_C',
  'sub_C2', 'past_due', 'price_pro_monthly', 'pro') as pro_failed;

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
select results_eq('select * from public.my_plan()', $$values ('bulk', 5, 50, false, 0)$$,
  'when the better subscription goes past_due, the other live one applies');

reset role;
set local role service_role;
select public.apply_stripe_subscription_event(
  'evt_c4', 'customer.subscription.deleted', '2026-07-02T00:00:00Z', 'cus_C',
  'sub_C1', 'canceled', 'price_bulk', 'bulk') as bulk_ended;

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
select results_eq('select * from public.my_plan()', $$values ('free', 0, 3, false, 0)$$,
  'with only past_due and canceled subscriptions, the account is on free');

-- ── the limits are data ──────────────────────────────────────────────────────
reset role;
set local role service_role;
select lives_ok($$update public.plans set max_sheets = 10 where plan = 'free'$$, 'the server raises the free limit');

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select results_eq('select * from public.my_plan()', $$values ('free', 0, 10, false, 5)$$, 'the new limit shows at once');
select results_eq(
  $$select status from public.push_sheets(pg_temp.change('b0000000-0000-0000-0000-000000000007'))$$,
  array['applied'], 'and the sheet that was rejected now fits');

reset role;
delete from public.plans where plan = 'free';
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select results_eq(
  $$select status, error like 'sheet_limit_unknown%' from public.push_sheets(pg_temp.change('b0000000-0000-0000-0000-000000000008'))$$,
  $$values ('rejected', true)$$, 'with no row for the plan, creating is refused, not unlimited');
select is_empty('select * from public.my_plan()', 'and my_plan has nothing to report');
select ok((private.plan_row_for('00000000-0000-0000-0000-00000000000b')).ai_explanations is not true,
  'nor does the entitlement helper grant a feature');

reset role;
select throws_ok($$delete from public.plans where plan = 'pro'$$, '23503', null,
  'a plan that subscriptions use cannot be deleted');

-- ── signed out ───────────────────────────────────────────────────────────────
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select * from public.my_plan()', '42501', null, 'anon has no plan');
select throws_ok('select * from public.plans', '42501', null, 'anon cannot read the plans table');

reset role;
select is((select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
  'every table in public has RLS on');

select * from finish();
rollback;
