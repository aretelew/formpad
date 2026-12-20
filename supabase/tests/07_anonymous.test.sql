-- Anonymous users (if anonymous sign-ins are ever turned on) store nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- C is the anonymous user. It owns a sheet here only because the test put it
-- there as postgres, to show that even then it can't be changed or shared.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000c', null);
insert into public.sheets (id, owner_id, name) values
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Planted');

create function pg_temp.change(p_id text) returns jsonb
language sql as $$ select jsonb_build_array(jsonb_build_object('id', p_id, 'base_seq', null, 'name', 'Sheet', 'rows', '[]'::jsonb)) $$;
-- Functions made by postgres are not executable by others by default (first migration), test helpers included.
grant execute on function pg_temp.change(text) to authenticated;

-- ── an anonymous user ────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","is_anonymous":true}';

select throws_ok(
  $$insert into public.sheets (id) values ('c0000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'an anonymous user cannot create a sheet');

select is_empty(
  $$update public.sheets set name = 'Changed' where id = 'c0000000-0000-0000-0000-000000000001' returning id$$,
  'nor change one');

select throws_ok(
  $$select * from public.push_sheets(pg_temp.change('c0000000-0000-0000-0000-000000000003'))$$,
  '28000', 'anonymous users cannot sync', 'push_sheets refuses the whole call');

select throws_ok(
  $$select * from public.push_sheets('[]')$$,
  '28000', 'anonymous users cannot sync', 'even an empty one');

select throws_ok(
  $$insert into public.sheet_shares (sheet_id) values ('c0000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'nor make a share link');

select lives_ok('select * from public.pull_sheets(0)', 'reading is not blocked');

reset role;
select results_eq(
  $$select name from public.sheets where owner_id = '00000000-0000-0000-0000-00000000000c'$$,
  array['Planted'], 'nothing was written');
select is((select count(*) from public.sheet_shares), 0::bigint, 'and nothing was shared');

-- ── is_anonymous: false ──────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","is_anonymous":false}';

select lives_ok(
  $$insert into public.sheets (id, name) values ('a0000000-0000-0000-0000-000000000001', 'One')$$,
  'a real user creates a sheet');
select results_eq(
  $$update public.sheets set name = 'Renamed' where id = 'a0000000-0000-0000-0000-000000000001' returning name$$,
  array['Renamed'], 'changes it');
select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000002'))$$,
  array['applied'], 'pushes');
select lives_ok(
  $$insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000001')$$,
  'and shares');

-- ── no is_anonymous claim at all ─────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  $$update public.sheets set name = 'Again' where id = 'a0000000-0000-0000-0000-000000000001' returning name$$,
  array['Again'], 'a token without the claim is a normal user: it changes a sheet');
select results_eq(
  $$select status from public.push_sheets(pg_temp.change('a0000000-0000-0000-0000-000000000003'))$$,
  array['applied'], 'pushes');
select lives_ok(
  $$insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000002')$$,
  'and shares');

select * from finish();
rollback;
