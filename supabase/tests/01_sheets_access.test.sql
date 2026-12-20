-- Who can touch sheets, and what the limits reject.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Two users, one sheet each.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.sheets (id, owner_id, name, rows) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'A one', '[{"id":1,"latex":"1+1","committed":true}]'),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'B one', '[{"id":1,"latex":"2+2","committed":true}]');

select is((select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
  'every table in public has RLS on');

-- ── as user A ────────────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  'select id from public.sheets',
  array['a0000000-0000-0000-0000-000000000001'::uuid],
  'A reads only A''s sheets');

select is_empty(
  $$select id from public.sheets where id = 'b0000000-0000-0000-0000-000000000001'$$,
  'A cannot read B''s sheet by id');

select lives_ok(
  $$insert into public.sheets (id, rows) values ('a0000000-0000-0000-0000-000000000002', '[{"id":7,"latex":"x","committed":false}]')$$,
  'A creates a sheet; the owner comes from the session');

select is(
  (select owner_id from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-00000000000a'::uuid,
  'the new sheet belongs to A');

select ok(
  (select seq > 0 and created_at is not null and updated_at is not null from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'),
  'the server stamps seq and timestamps');

select throws_ok(
  $$insert into public.sheets (id, owner_id) values ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b')$$,
  '42501', null, 'A cannot create a sheet owned by B');

select is_empty(
  $$update public.sheets set name = 'taken' where id = 'b0000000-0000-0000-0000-000000000001' returning id$$,
  'A''s update of B''s sheet changes nothing');

select is_empty(
  $$update public.sheets set deleted_at = now() where id = 'b0000000-0000-0000-0000-000000000001' returning id$$,
  'A cannot trash B''s sheet');

select throws_ok(
  $$delete from public.sheets where id = 'b0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot delete B''s sheet');

select throws_ok(
  $$delete from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'no client hard-deletes, not even its own sheet');

select throws_ok(
  $$update public.sheets set owner_id = '00000000-0000-0000-0000-00000000000b' where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot give a sheet to B');

select throws_ok(
  $$update public.sheets set seq = 1 where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot set seq');

select throws_ok(
  $$insert into public.sheets (id) values ('b0000000-0000-0000-0000-000000000001')$$,
  '23505', null, 'A cannot take over B''s sheet id');

-- Limits.
select throws_ok(
  $$update public.sheets set name = repeat('n', 121) where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a name over 120 characters is rejected');

select throws_ok(
  $$update public.sheets set name = '   ' where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a blank name is rejected');

select throws_ok(
  $$update public.sheets set rows = '{"id":1}' where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'rows must be an array');

select throws_ok(
  $$update public.sheets set rows = (select jsonb_agg(jsonb_build_object('id', i, 'latex', 'x', 'committed', false)) from generate_series(1, 501) i)
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'more than 500 rows is rejected');

select lives_ok(
  $$update public.sheets set rows = (select jsonb_agg(jsonb_build_object('id', i, 'latex', 'x', 'committed', false)) from generate_series(1, 500) i)
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '500 rows is accepted');

select throws_ok(
  $$update public.sheets set rows = jsonb_build_array(jsonb_build_object('id', 1, 'latex', repeat('x', 4001), 'committed', false))
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'latex over 4000 characters is rejected');

select throws_ok(
  $$update public.sheets set rows = (select jsonb_agg(jsonb_build_object('id', i, 'latex', repeat('x', 3000), 'committed', false)) from generate_series(1, 100) i)
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a rows document over 256 KB is rejected');

select throws_ok(
  $$update public.sheets set rows = '[{"id":1,"latex":"x"}]' where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a row missing a field is rejected');

select throws_ok(
  $$update public.sheets set rows = '[{"id":"1","latex":"x","committed":false}]' where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a row id that is not a number is rejected');

select throws_ok(
  $$update public.sheets set rows = '[{"id":1,"latex":"x","committed":false},{"id":1,"latex":"y","committed":false}]'
    where id = 'a0000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'duplicate row ids are rejected');

-- ── signed out ───────────────────────────────────────────────────────────────
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

select throws_ok('select id from public.sheets', '42501', null, 'anon cannot read sheets');
select throws_ok(
  $$insert into public.sheets (id) values ('c0000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'anon cannot create sheets');
select throws_ok('select * from public.pull_sheets(0)', '42501', null, 'anon cannot pull');
select throws_ok($$select * from public.push_sheets('[]')$$, '42501', null, 'anon cannot push');

-- ── afterwards ───────────────────────────────────────────────────────────────
reset role;

select is(
  (select name from public.sheets where id = 'b0000000-0000-0000-0000-000000000001'),
  'B one', 'B''s sheet is untouched');

select is(
  (select owner_id from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-00000000000a'::uuid, 'A''s sheet is still A''s');

-- Deleting the account takes its sheets with it.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select count(*) from public.sheets where owner_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting a user deletes their sheets');

select * from finish();
rollback;
