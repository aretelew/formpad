-- Push, pull, conflicts and tombstones.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- Values carried between steps live in settings: readable under any role.
create function pg_temp.keep(p_name text, p_value text) returns void
language sql as $$ select set_config('test.' || p_name, p_value, true) $$;
create function pg_temp.kept(p_name text) returns bigint
language sql as $$ select current_setting('test.' || p_name)::bigint $$;
-- Functions made by postgres are not executable by others by default (first migration), test helpers included.
grant execute on function pg_temp.keep(text, text), pg_temp.kept(text) to authenticated;

-- ── A, first device: create two sheets ───────────────────────────────────────
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select is_empty('select * from public.pull_sheets(0)', 'a new account pulls nothing');

select results_eq(
  $$select sheet_id, status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":null,"name":null,
       "rows":[{"id":1,"latex":"1+1","committed":true}],
       "client_created_at":"2026-01-01T00:00:00Z","client_updated_at":"2026-01-01T00:00:01Z"},
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":null,"name":"Second",
       "rows":[{"id":1,"latex":"x^2","committed":false}],
       "client_created_at":"2026-01-01T00:00:02Z","client_updated_at":"2026-01-01T00:00:03Z"}
    ]')$$,
  $$values ('a0000000-0000-0000-0000-000000000001'::uuid, 'applied'),
           ('a0000000-0000-0000-0000-000000000002'::uuid, 'applied')$$,
  'pushing new sheets applies them');

select results_eq(
  'select id from public.pull_sheets(0)',
  array['a0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid],
  'a pull from 0 returns both, oldest change first');

select is(
  (select client_updated_at from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  '2026-01-01T00:00:01Z'::timestamptz, 'the client''s clock is kept as data');

select pg_temp.keep('cursor1', (select max(seq)::text from public.pull_sheets(0)));
select pg_temp.keep('s1_v1', (select seq::text from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'));

select is_empty(
  format('select * from public.pull_sheets(%s)', pg_temp.kept('cursor1')),
  'nothing new after the cursor');

select results_eq(
  'select id from public.pull_sheets(0, 1)',
  array['a0000000-0000-0000-0000-000000000001'::uuid],
  'the limit pages a pull');

-- ── edit sheet 1 ─────────────────────────────────────────────────────────────
select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":%s,"name":"Renamed",
       "rows":[{"id":1,"latex":"1+2","committed":true}],"client_updated_at":"2026-01-02T00:00:00Z"}]')$$,
    pg_temp.kept('s1_v1')),
  array['applied'],
  'an edit with the current base_seq applies');

select results_eq(
  format('select id, name from public.pull_sheets(%s)', pg_temp.kept('cursor1')),
  $$values ('a0000000-0000-0000-0000-000000000001'::uuid, 'Renamed')$$,
  'a pull after the cursor returns only the changed sheet');

select ok(
  (select seq > pg_temp.kept('cursor1') from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  'the edit moved the sheet past the cursor');

-- ── a second device still on the old revision ────────────────────────────────
select results_eq(
  format($$select status, (sheet).name from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":%s,"name":"Stale",
       "rows":[{"id":1,"latex":"9","committed":true}],"client_updated_at":"2026-01-03T00:00:00Z"}]')$$,
    pg_temp.kept('s1_v1')),
  $$values ('conflict', 'Renamed')$$,
  'a push from a stale base_seq is a conflict and returns the server''s sheet');

select is(
  (select name from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  'Renamed', 'a conflict writes nothing');

select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":%s,"name":"Renamed",
       "rows":[{"id":1,"latex":"1+2","committed":true}],"client_updated_at":"2026-01-02T00:00:00Z"}]')$$,
    pg_temp.kept('s1_v1')),
  array['unchanged'],
  'pushing what the server already holds is a no-op, whatever the base_seq (safe retry)');

select results_eq(
  $$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-00000000dead","base_seq":5,"name":null,"rows":[]}]')$$,
  array['missing'],
  'an edit to a sheet the server never had is reported missing');

-- ── one bad change does not block the batch ──────────────────────────────────
select results_eq(
  $$select sheet_id, status, error is not null from public.push_sheets(jsonb_build_array(
      jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000003', 'base_seq', null, 'name', repeat('n', 121), 'rows', '[]'::jsonb),
      jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000004', 'base_seq', null, 'name', 'Fine', 'rows', '[]'::jsonb)))$$,
  $$values ('a0000000-0000-0000-0000-000000000003'::uuid, 'rejected', true),
           ('a0000000-0000-0000-0000-000000000004'::uuid, 'applied', false)$$,
  'an oversized change is rejected; the rest of the batch applies');

select is_empty(
  $$select 1 from public.sheets where id = 'a0000000-0000-0000-0000-000000000003'$$,
  'the rejected sheet was not stored');

select throws_ok(
  $$select * from public.push_sheets((select jsonb_agg(jsonb_build_object('id', gen_random_uuid())) from generate_series(1, 51)))$$,
  '22023', null, 'more than 50 changes in one call is refused');

-- ── trash, restore, purge ────────────────────────────────────────────────────
select pg_temp.keep('cursor2', (select max(seq)::text from public.pull_sheets(0)));
select pg_temp.keep('s2_v1', (select seq::text from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'));

select results_eq(
  format($$select status, (sheet).deleted_at is not null from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":%s,"name":"Second",
       "rows":[{"id":1,"latex":"x^2","committed":false}],"client_updated_at":"2026-01-04T00:00:00Z","deleted":true}]')$$,
    pg_temp.kept('s2_v1')),
  $$values ('applied', true)$$,
  'moving a sheet to the trash applies');

select results_eq(
  format('select id, deleted_at is not null, purged_at is not null, jsonb_array_length(rows) from public.pull_sheets(%s)', pg_temp.kept('cursor2')),
  $$values ('a0000000-0000-0000-0000-000000000002'::uuid, true, false, 1)$$,
  'the pull returns the trashed sheet as a tombstone, content kept');

select pg_temp.keep('s2_v2', (select seq::text from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'));

select results_eq(
  format($$select status, (sheet).deleted_at is null from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":%s,"name":"Second",
       "rows":[{"id":1,"latex":"x^2","committed":false}],"client_updated_at":"2026-01-05T00:00:00Z","deleted":false}]')$$,
    pg_temp.kept('s2_v2')),
  $$values ('applied', true)$$,
  'restoring from the trash applies');

select pg_temp.keep('cursor3', (select max(seq)::text from public.pull_sheets(0)));
select pg_temp.keep('s2_v3', (select seq::text from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'));

select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":%s,"purged":true}]')$$,
    pg_temp.kept('s2_v3')),
  array['applied'],
  'deleting for good applies');

select results_eq(
  format('select id, purged_at is not null, deleted_at is not null, name, rows from public.pull_sheets(%s)', pg_temp.kept('cursor3')),
  $$values ('a0000000-0000-0000-0000-000000000002'::uuid, true, true, null::text, '[]'::jsonb)$$,
  'the pull returns the purged sheet as an empty tombstone');

select pg_temp.keep('s2_v4', (select seq::text from public.sheets where id = 'a0000000-0000-0000-0000-000000000002'));

select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":%s,"name":"Back",
       "rows":[{"id":1,"latex":"1","committed":false}],"deleted":false}]')$$,
    pg_temp.kept('s2_v4')),
  array['conflict'],
  'a purged sheet cannot be edited back to life');

select throws_ok(
  $$update public.sheets set name = 'Back', purged_at = null, deleted_at = null where id = 'a0000000-0000-0000-0000-000000000002'$$,
  '23514', null, 'nor by a direct update');

select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000002","base_seq":%s,"purged":true}]')$$,
    pg_temp.kept('s2_v3')),
  array['unchanged'],
  'purging again is a no-op');

-- ── B ────────────────────────────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';

select is_empty('select * from public.pull_sheets(0)', 'B pulls none of A''s changes');

select results_eq(
  $$select status, sheet is null from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":null,"name":"Mine now","rows":[]}]')$$,
  $$values ('id_taken', true)$$,
  'B pushing under A''s sheet id is told the id is taken, and sees nothing of A''s sheet');

select results_eq(
  format($$select status from public.push_sheets('[
      {"id":"a0000000-0000-0000-0000-000000000001","base_seq":%s,"name":"Mine now","rows":[]}]')$$,
    (select current_setting('test.cursor3'))),
  array['missing'],
  'B cannot edit A''s sheet by guessing a base_seq');

select results_eq(
  $$select status from public.push_sheets('[
      {"id":"b0000000-0000-0000-0000-000000000001","base_seq":null,"name":"B one","rows":[]}]')$$,
  array['applied'], 'B pushes its own sheet');

select is(
  (select count(*) from public.push_sheets(
     (select jsonb_agg(jsonb_build_object('id', gen_random_uuid())) from generate_series(1, 50)))
   where status = 'applied'),
  50::bigint, '50 changes in one call are accepted');

-- ── afterwards ───────────────────────────────────────────────────────────────
reset role;

select is(
  (select name from public.sheets where id = 'a0000000-0000-0000-0000-000000000001'),
  'Renamed', 'A''s sheet is untouched by B');

select is((select count(distinct seq) from public.sheets), (select count(*) from public.sheets),
  'every sheet has its own seq');

-- ── one owner lock ───────────────────────────────────────────────────────────
-- Every writer must lock the same key, so only private.lock_owner may take the lock itself.
reset role;
select is_empty(
  $$select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc like '%pg_advisory_xact_lock%'
      and (n.nspname, p.proname) <> ('private', 'lock_owner')$$,
  'only private.lock_owner takes the owner''s advisory lock');

select * from finish();
rollback;
