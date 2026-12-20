-- Share links: who can make them, what they open, and that revoking is immediate.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.sheets (id, owner_id, name, rows) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Shared', '[{"id":1,"latex":"1+1","committed":true}]'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Private', '[]'),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'B one', '[]');
insert into public.sheets (id, owner_id, name, deleted_at) values
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Trashed', now());

create function pg_temp.token() returns text
language sql as $$ select current_setting('test.token') $$;
-- Functions made by postgres are not executable by others by default (first migration), test helpers included.
grant execute on function pg_temp.token() to anon, authenticated;

-- ── A makes a link ───────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000001')$$,
  'A shares its own sheet');

select set_config('test.token', (select token from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000001'), true) is not null as kept;

select matches(pg_temp.token(), '^[A-Za-z0-9_-]{43}$', 'the token is 43 base64url characters (256 bits)');

select ok(
  position(replace('a0000000-0000-0000-0000-000000000001', '-', '') in pg_temp.token()) = 0,
  'the token does not contain the sheet id');

select throws_ok(
  $$insert into public.sheet_shares (sheet_id, token) values ('a0000000-0000-0000-0000-000000000002', repeat('a', 43))$$,
  '42501', null, 'a client cannot choose its own token');

select throws_ok(
  format($$update public.sheet_shares set token = %L where sheet_id = 'a0000000-0000-0000-0000-000000000001'$$, repeat('a', 43)),
  '42501', null, 'a client cannot change a token');

select throws_ok(
  $$insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000001')$$,
  '23505', null, 'one link per sheet');

select throws_ok(
  $$insert into public.sheet_shares (sheet_id) values ('b0000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'A cannot share B''s sheet');

-- ── B ────────────────────────────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select is_empty('select 1 from public.sheet_shares', 'B cannot list A''s links');

select is_empty(
  $$delete from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000001' returning id$$,
  'B cannot revoke A''s link');

select results_eq(
  format('select name, rows from public.get_shared_sheet(%L)', pg_temp.token()),
  $$values ('Shared', '[{"id":1,"latex":"1+1","committed":true}]'::jsonb)$$,
  'a signed-in user with the link reads the sheet');

select is_empty(
  $$select 1 from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'$$,
  'but still cannot read it from the table');

-- Copying is a read through the link, then an ordinary push into B's account.
select results_eq(
  format($$select status from public.push_sheets(jsonb_build_array(jsonb_build_object(
      'id', 'b0000000-0000-0000-0000-000000000002', 'base_seq', null,
      'name', (select name from public.get_shared_sheet(%1$L)),
      'rows', (select rows from public.get_shared_sheet(%1$L)))))$$, pg_temp.token()),
  array['applied'], 'B copies the shared sheet into its own account');

select results_eq(
  $$select owner_id, name from public.sheets where id = 'b0000000-0000-0000-0000-000000000002'$$,
  $$values ('00000000-0000-0000-0000-00000000000b'::uuid, 'Shared')$$,
  'the copy belongs to B');

-- ── signed out ───────────────────────────────────────────────────────────────
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

select results_eq(
  format('select name, rows from public.get_shared_sheet(%L)', pg_temp.token()),
  $$values ('Shared', '[{"id":1,"latex":"1+1","committed":true}]'::jsonb)$$,
  'anon with the link reads the sheet');

select is_empty(
  format('select 1 from public.get_shared_sheet(%L)', translate(pg_temp.token(), 'abcdefghij', 'bcdefghija')),
  'a wrong token opens nothing');

select is_empty($$select 1 from public.get_shared_sheet('')$$, 'an empty token opens nothing');

select throws_ok('select 1 from public.sheets', '42501', null, 'anon cannot read the sheets table');
select throws_ok('select 1 from public.sheet_shares', '42501', null, 'anon cannot read the links table');

-- ── the sheet goes to the trash and comes back ───────────────────────────────
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
update public.sheets set deleted_at = now() where id = 'a0000000-0000-0000-0000-000000000001';

select throws_ok(
  $$insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'a sheet in the trash cannot be shared');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is_empty(
  format('select 1 from public.get_shared_sheet(%L)', pg_temp.token()),
  'the link opens nothing while the sheet is in the trash');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
update public.sheets set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000001';

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select isnt_empty(
  format('select 1 from public.get_shared_sheet(%L)', pg_temp.token()),
  'and works again once the sheet is restored');

-- ── A revokes ────────────────────────────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select isnt_empty(
  $$delete from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000001' returning id$$,
  'A revokes the link');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is_empty(
  format('select 1 from public.get_shared_sheet(%L)', pg_temp.token()),
  'the revoked link stops working at once');

reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty(
  format('select 1 from public.get_shared_sheet(%L)', pg_temp.token()),
  'for signed-in users too');

-- ── deleting for good takes the link with it ─────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
insert into public.sheet_shares (sheet_id) values ('a0000000-0000-0000-0000-000000000002');
select set_config('test.token2', (select token from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000002'), true) is not null as kept;

update public.sheets set deleted_at = now() where id = 'a0000000-0000-0000-0000-000000000002';
select is(
  (select token from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000002'),
  current_setting('test.token2'), 'trashing a sheet keeps its link row and token');
select is_empty(
  format('select 1 from public.get_shared_sheet(%L)', current_setting('test.token2')),
  'the link of a trashed sheet opens nothing');

update public.sheets set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000002';
select results_eq(
  format('select name from public.get_shared_sheet(%L)', current_setting('test.token2')),
  array['Private'], 'restoring makes the same token work again');

select results_eq(
  $$select status from public.push_sheets(jsonb_build_array(jsonb_build_object(
      'id', 'a0000000-0000-0000-0000-000000000002',
      'base_seq', (select seq from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'),
      'purged', true)))$$,
  array['applied'], 'A deletes the shared sheet for good');

reset role;
select is(
  (select count(*) from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000002'),
  0::bigint, 'purging a sheet deletes its share row, so the token is gone for good');

-- ── the private schema stays private ─────────────────────────────────────────
-- anon has USAGE on private (for get_shared_sheet), so a function added there
-- must not be executable unless it is granted.
create function private.throwaway() returns integer language sql as 'select 1';

select ok(not has_function_privilege('anon', 'private.throwaway()', 'execute'),
  'a new function in private is not executable by anon');
select ok(not has_function_privilege('authenticated', 'private.throwaway()', 'execute'),
  'nor by a signed-in user, until it is granted');

select results_eq(
  $$select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace = 'private'::regnamespace and has_function_privilege('anon', p.oid, 'execute')$$,
  array['private.get_shared_sheet(text)'],
  'get_shared_sheet is the only function in private that anon can execute');

select * from finish();
rollback;
