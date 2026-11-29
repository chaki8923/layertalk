\set ON_ERROR_STOP on
begin;

insert into auth.users (id, is_anonymous, created_at) values
  ('10000000-0000-4000-8000-000000000001', false, now()),
  ('10000000-0000-4000-8000-000000000002', true, now()),
  ('10000000-0000-4000-8000-000000000003', true, now() - interval '32 days'),
  ('10000000-0000-4000-8000-000000000004', true, now() - interval '32 days');

insert into public.rooms (id, code, owner_id) values
  ('20000000-0000-4000-8000-000000000001', 'ZTEST2', '10000000-0000-4000-8000-000000000001');
insert into public.room_members (room_id, user_id, role) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner');
insert into public.moderation_rules (room_id) values ('20000000-0000-4000-8000-000000000001');
insert into private.room_passcodes (room_id, passcode_hash)
values ('20000000-0000-4000-8000-000000000001', extensions.crypt('sample-old', extensions.gen_salt('bf')));

insert into public.audience_room_access (room_id, user_id, expires_at) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', now() - interval '2 days');

insert into public.presentation_sessions (id, room_id, owner_id, entitlement_snapshot, started_at, ended_at)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, r.id, r.owner_id, snapshot, started, ended
from public.rooms r
cross join (values
  (1, '{"paid":false}'::jsonb, now() - interval '3 hours', now() - interval '2 hours'),
  (2, '{"paid":false}'::jsonb, now() - interval '1 hour', null::timestamptz),
  (3, '{"paid":false}'::jsonb, now() - interval '10 days', now() - interval '9 days'),
  (4, '{"paid":true}'::jsonb, now() - interval '10 days', now() - interval '9 days'),
  (5, '{"paid":true}'::jsonb, now() - interval '32 days', now() - interval '31 days')
) as fixtures(n, snapshot, started, ended)
where r.code = 'ZTEST2';

insert into public.comments (id, room_id, content, presentation_session_id, created_at)
select ('40000000-0000-4000-8000-00000000000' || n)::uuid, r.id, body, s, posted
from public.rooms r
cross join (values
  (1, 'ended session', '30000000-0000-4000-8000-000000000001'::uuid, now() - interval '150 minutes'),
  (2, 'live session', '30000000-0000-4000-8000-000000000002'::uuid, now() - interval '30 minutes'),
  (3, 'expired free', '30000000-0000-4000-8000-000000000003'::uuid, now() - interval '10 days'),
  (4, 'retained paid', '30000000-0000-4000-8000-000000000004'::uuid, now() - interval '10 days'),
  (5, 'expired paid', '30000000-0000-4000-8000-000000000005'::uuid, now() - interval '32 days'),
  (6, 'waiting room', null, now() - interval '90 minutes'),
  (7, 'old waiting room', null, now() - interval '5 hours')
) as fixtures(n,body,s,posted)
where r.code = 'ZTEST2';

insert into public.stamp_events (room_id, presentation_session_id, sender_id, stamp_key, count, created_at)
values
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000002', 'clap', 1, now() - interval '10 days'),
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004',
   '10000000-0000-4000-8000-000000000002', 'clap', 1, now() - interval '10 days');

insert into public.room_stamps (id, room_id, path, client_id, created_at) values
  ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001/expired.webp', 'fixture-client', now() - interval '10 days');
insert into storage.objects (bucket_id, name, created_at) values
  ('room-stamps', '20000000-0000-4000-8000-000000000001/expired.webp', now() - interval '10 days'),
  ('room-branding', '20000000-0000-4000-8000-000000000001/orphan.png', now() - interval '2 days'),
  ('room-branding', '20000000-0000-4000-8000-000000000001/uploading.png', now());

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","is_anonymous":true}', true);
do $$
declare visible text[];
begin
  if not (select requires_passcode from public.find_public_room_by_code('ZTEST2'))
    or has_table_privilege(current_user, 'private.room_passcodes', 'SELECT')
    or has_function_privilege(current_user, 'public.run_event_data_retention()', 'EXECUTE')
    then raise exception 'unexpected public passcode or retention permissions';
  end if;

  perform public.join_room('ZTEST2', 'sample-old');
  select array_agg(content order by content) into visible from public.comments
    where room_id = '20000000-0000-4000-8000-000000000001';
  if visible is distinct from array['live session', 'waiting room'] then
    raise exception 'audience comment visibility is incorrect';
  end if;
  perform public.toggle_comment_like('40000000-0000-4000-8000-000000000002', null);
  if (select count(*) from public.liked_comment_ids('20000000-0000-4000-8000-000000000001', null)) <> 1 then
    raise exception 'live comment likes are broken';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","is_anonymous":false}', true);
do $$
begin
  if (select count(*) from public.comments where room_id = '20000000-0000-4000-8000-000000000001') <> 7 then
    raise exception 'presenter lost access to history';
  end if;
  perform public.set_room_passcode('20000000-0000-4000-8000-000000000001', 'sample-new');
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","is_anonymous":true}', true);
do $$
begin
  if exists (select 1 from public.comments where room_id = '20000000-0000-4000-8000-000000000001')
    or exists (
      select 1 from public.audience_room_access
      where room_id = '20000000-0000-4000-8000-000000000001' and expires_at > now()
    ) then raise exception 'passcode rotation left a valid audience admission';
  end if;
  perform public.join_room('ZTEST2', 'sample-new');
  if (select count(*) from public.comments where room_id = '20000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'audience could not rejoin';
  end if;
end;
$$;

reset role;
set local role service_role;
do $$
declare sweep record;
begin
  select * into sweep from public.run_event_data_retention();
  if sweep.deleted_comments <> 2 or sweep.deleted_stamp_events <> 1
    or sweep.expired_stamp_ids <> array['50000000-0000-4000-8000-000000000001'::uuid]
    or sweep.orphaned_branding_paths <> array['20000000-0000-4000-8000-000000000001/orphan.png']
    or sweep.anonymous_user_ids <> array['10000000-0000-4000-8000-000000000003'::uuid]
    or not exists (select 1 from public.comments where content = 'retained paid')
    then raise exception 'retention eligibility is incorrect';
  end if;
  select * into sweep from public.run_event_data_retention();
  if sweep.deleted_comments <> 0 then raise exception 'retention retry is not idempotent'; end if;
end;
$$;

rollback;
