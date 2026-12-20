-- The trash empties after 30 days. Tests the purge itself, not the schedule.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

insert into public.sheets (id, owner_id, name, rows) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'A 40 days', '[{"id":1,"latex":"1","committed":true}]'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'A 29 days', '[{"id":1,"latex":"2","committed":true}]'),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'A live', '[{"id":1,"latex":"3","committed":true}]'),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'B 35 days', '[{"id":1,"latex":"4","committed":true}]');
insert into public.sheet_shares (sheet_id, owner_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a');

-- Backdate the trash. The write trigger always stamps the server's time, so step around it.
alter table public.sheets disable trigger user;
update public.sheets set deleted_at = now() - interval '40 days' where id = 'a0000000-0000-0000-0000-000000000001';
update public.sheets set deleted_at = now() - interval '29 days' where id = 'a0000000-0000-0000-0000-000000000002';
update public.sheets set deleted_at = now() - interval '35 days' where id = 'b0000000-0000-0000-0000-000000000001';
alter table public.sheets enable trigger user;

select set_config('test.cursor', (select max(seq)::text from public.sheets), true) is not null as kept;

select is((select count(*) from cron.job where jobname = 'purge-expired-trash'), 1::bigint, 'the purge job is scheduled');

-- ── batched: one call does about p_limit, oldest first ───────────────────────
select is(private.purge_expired_trash(1), 1, 'a batch of 1 purges one sheet');
select ok(
  (select purged_at is not null from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  'the oldest goes first');
select ok(
  (select purged_at is null from public.sheets where id = 'b0000000-0000-0000-0000-000000000001'),
  'the rest waits for the next run');

select is(private.purge_expired_trash(), 1, 'the next run purges what is left');
select is(private.purge_expired_trash(), 0, 'running again purges nothing');

-- ── what a purge leaves ──────────────────────────────────────────────────────
select results_eq(
  $$select name, rows, deleted_at is not null from public.sheets where id in ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001') order by id$$,
  $$values (null::text, '[]'::jsonb, true), (null::text, '[]'::jsonb, true)$$,
  'purged sheets are empty tombstones');

select ok(
  (select bool_and(seq > current_setting('test.cursor')::bigint) from public.sheets where purged_at is not null),
  'each got a new seq');

select results_eq(
  $$select name, purged_at is null, jsonb_array_length(rows) from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'$$,
  $$values ('A 29 days', true, 1)$$, 'a sheet trashed 29 days ago is untouched');

select results_eq(
  $$select name, deleted_at is null, purged_at is null from public.sheets where id = 'a0000000-0000-0000-0000-000000000003'$$,
  $$values ('A live', true, true)$$, 'a live sheet is untouched');

select is_empty(
  $$select 1 from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000001'$$,
  'the purged sheet''s share row is gone');
select isnt_empty(
  $$select 1 from public.sheet_shares where sheet_id = 'a0000000-0000-0000-0000-000000000002'$$,
  'the share row of a sheet still in the trash stays');

-- A shorter retention is a parameter, for when the policy changes.
select is(private.purge_expired_trash(1000, interval '7 days'), 1, 'the retention period is a parameter');

-- ── the owner's devices hear about it ────────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select results_eq(
  format('select id, purged_at is not null from public.pull_sheets(%s)', current_setting('test.cursor')),
  $$values ('a0000000-0000-0000-0000-000000000001'::uuid, true), ('a0000000-0000-0000-0000-000000000002'::uuid, true)$$,
  'a pull after the old cursor returns the purged tombstones, and only A''s');

select results_eq('select sheet_count from public.my_plan()', array[1], 'purged sheets stop counting toward the plan');

select results_eq(
  $$select status from public.push_sheets(jsonb_build_array(jsonb_build_object(
      'id', 'a0000000-0000-0000-0000-000000000001', 'base_seq', 1, 'name', 'Back', 'rows', '[]'::jsonb)))$$,
  array['conflict'], 'a device that edited the sheet offline gets a conflict, not a resurrection');

select throws_ok('select private.purge_expired_trash()', '42501', null, 'a user cannot run the purge');

-- Restoring in time saves a sheet.
reset role;
insert into public.sheets (id, owner_id, name) values
  ('b0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'B restored');
alter table public.sheets disable trigger user;
update public.sheets set deleted_at = now() - interval '31 days' where id = 'b0000000-0000-0000-0000-000000000002';
alter table public.sheets enable trigger user;
update public.sheets set deleted_at = null where id = 'b0000000-0000-0000-0000-000000000002';

select is(private.purge_expired_trash(), 0, 'a restored sheet is not purged');
select is((select name from public.sheets where id = 'b0000000-0000-0000-0000-000000000002'), 'B restored', 'and keeps its content');

set local role service_role;
select throws_ok('select private.purge_expired_trash()', '42501', null, 'the secret key cannot run the purge either: only the scheduled job');
reset role;

select is(
  (select count(*) from public.sheets where purged_at is not null and (name is not null or rows <> '[]'::jsonb)),
  0::bigint, 'no purged sheet keeps any content');

select * from finish();
rollback;
