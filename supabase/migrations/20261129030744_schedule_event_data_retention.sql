-- Classify by the event's entitlement, not by whether the room has ever paid.
create function private.event_data_expired(
  p_room_id uuid, p_session_id uuid, p_created_at timestamptz
) returns boolean language sql stable set search_path = '' as $$
  select case
    when p_created_at <= now() - interval '30 days' then true
    when p_created_at > now() - interval '7 days' then false
    when p_session_id is not null then not exists (
      select 1 from public.presentation_sessions s
      where s.id = p_session_id and s.room_id = p_room_id
        and s.entitlement_snapshot -> 'paid' = 'true'::jsonb
    )
    else not exists (
      select 1 from public.entitlements e
      where e.room_id = p_room_id and p_created_at >= e.starts_at
        and p_created_at < e.expires_at
        and (e.revoked_at is null or p_created_at < e.revoked_at)
    )
  end;
$$;
revoke all on function private.event_data_expired(uuid, uuid, timestamptz) from public, anon, authenticated;

create index comments_created_at_idx on public.comments (created_at);
create index stamp_events_created_at_idx on public.stamp_events (created_at);
create index room_stamps_created_at_idx on public.room_stamps (created_at);

-- Keep the Storage metadata intact until the Storage API removes the object.
-- Auth deletion also uses its Admin API. Return only bounded batches of IDs.
create function public.run_event_data_retention()
returns table (
  deleted_comments integer,
  deleted_stamp_events integer,
  expired_stamp_ids uuid[],
  expired_stamp_paths text[],
  orphaned_stamp_paths text[],
  orphaned_branding_paths text[],
  anonymous_user_ids uuid[]
)
language plpgsql security definer set search_path = '' as $$
begin
  with due as (
    select c.id from public.comments c
    where c.created_at <= now() - interval '7 days'
      and private.event_data_expired(c.room_id, c.presentation_session_id, c.created_at)
    order by c.created_at, c.id
    limit 1000
    for update skip locked
  )
  delete from public.comments c using due where c.id = due.id;
  get diagnostics deleted_comments = row_count;

  with due as (
    select s.id from public.stamp_events s
    where s.created_at <= now() - interval '7 days'
      and private.event_data_expired(s.room_id, s.presentation_session_id, s.created_at)
    order by s.created_at, s.id
    limit 1000
    for update skip locked
  )
  delete from public.stamp_events s using due where s.id = due.id;
  get diagnostics deleted_stamp_events = row_count;

  select coalesce(array_agg(s.id), '{}'::uuid[]), coalesce(array_agg(s.path), '{}'::text[])
    into expired_stamp_ids, expired_stamp_paths
  from (
    select r.id, r.path from public.room_stamps r
    where r.created_at <= now() - interval '7 days'
      and private.event_data_expired(r.room_id, null, r.created_at)
    order by r.created_at, r.id
    limit 100
  ) s;

  -- Give in-progress uploads time to write their referencing row.
  orphaned_stamp_paths := array(
    select o.name from storage.objects o
    where o.bucket_id = 'room-stamps' and o.created_at <= now() - interval '1 day'
      and not exists (select 1 from public.room_stamps s where s.path = o.name)
    order by o.created_at, o.id
    limit 100
  );
  orphaned_branding_paths := array(
    select o.name from storage.objects o
    where o.bucket_id = 'room-branding' and o.created_at <= now() - interval '1 day'
      and not exists (select 1 from public.room_branding b where b.logo_path = o.name)
      and not exists (select 1 from public.display_presets p where p.logo_path = o.name)
    order by o.created_at, o.id
    limit 100
  );

  anonymous_user_ids := array(
    select u.id from auth.users u
    where u.is_anonymous and u.created_at <= now() - interval '30 days'
      and (u.last_sign_in_at is null or u.last_sign_in_at <= now() - interval '30 days')
      and not exists (select 1 from public.audience_room_access a where a.user_id = u.id and a.expires_at > now() - interval '30 days')
      and not exists (select 1 from public.rooms r where r.owner_id = u.id)
      and not exists (select 1 from public.room_stamps s where s.owner_user_id = u.id)
      and not exists (select 1 from storage.objects o where o.owner_id = u.id::text)
    order by u.created_at, u.id
    limit 100
  );
  return next;
end;
$$;
revoke all on function public.run_event_data_retention() from public, anon, authenticated;
grant execute on function public.run_event_data_retention() to service_role;
