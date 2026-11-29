-- Keep credentials outside the Data API and the Realtime publication.
create table private.room_passcodes (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  passcode_hash text not null
);
alter table private.room_passcodes enable row level security;
revoke all on private.room_passcodes from public, anon, authenticated;

insert into private.room_passcodes (room_id, passcode_hash)
select room_id, entry_passcode_hash from public.moderation_rules
where entry_passcode_hash is not null;

-- Admissions granted while the old, expired gate was open must be rechecked.
update public.audience_room_access a
set expires_at = now()
where a.expires_at > now()
  and exists (select 1 from private.room_passcodes p where p.room_id = a.room_id);

create or replace function public.find_public_room_by_code(p_code text)
returns table(id uuid, code text, title text, language text, requires_passcode boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.code, r.title, r.language, p.room_id is not null
  from public.rooms r left join private.room_passcodes p on p.room_id = r.id
  where r.code = upper(regexp_replace(btrim(p_code), '\s', '', 'g'))
  limit 1;
$$;

create or replace function public.join_room(p_code text, p_passcode text default null)
returns table(id uuid, code text, title text, language text)
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms;
  v_user_id uuid := auth.uid();
  v_hash text;
  v_passcode text := private.normalize_room_passcode(p_passcode);
begin
  if v_user_id is null then raise exception 'anonymous session required'; end if;
  -- Serialize passcode edits with admissions. Independent joins can share the lock.
  select r.* into v_room from public.rooms r
  where r.code = upper(regexp_replace(btrim(p_code), '\s', '', 'g'))
  for share;
  if v_room.id is null then return; end if;
  if exists (
    select 1 from public.room_participant_blocks b
    where b.room_id = v_room.id and b.user_id = v_user_id
  ) then raise exception 'room participant blocked' using errcode = 'insufficient_privilege'; end if;

  select p.passcode_hash into v_hash from private.room_passcodes p where p.room_id = v_room.id;
  if v_hash is not null and (v_passcode is null or extensions.crypt(v_passcode, v_hash) is distinct from v_hash) then
    raise exception 'invalid room passcode' using errcode = 'invalid_password';
  end if;

  insert into public.audience_room_access(room_id, user_id, expires_at)
  values (v_room.id, v_user_id, now() + interval '12 hours')
  on conflict on constraint audience_room_access_pkey
  do update set expires_at = excluded.expires_at;
  return query select v_room.id, v_room.code, v_room.title, v_room.language;
end;
$$;

create or replace function public.set_room_passcode(p_room_id uuid, p_passcode text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_passcode text := private.normalize_room_passcode(p_passcode);
begin
  if not private.is_room_operator(p_room_id) then raise exception 'room access denied'; end if;
  perform 1 from public.rooms where id = p_room_id for update;
  select passcode_hash into v_hash from private.room_passcodes where room_id = p_room_id;

  if v_passcode is null then
    if v_hash is null then return; end if;
    delete from private.room_passcodes where room_id = p_room_id;
  else
    if v_hash is null and private.active_entitlement_id(p_room_id) is null then
      raise exception 'active Event Pass required';
    end if;
    if char_length(v_passcode) not between 4 and 12 then
      raise exception 'passcode must contain 4 to 12 characters';
    end if;
    if v_hash is not null and extensions.crypt(v_passcode, v_hash) = v_hash then return; end if;
    insert into private.room_passcodes (room_id, passcode_hash)
    values (p_room_id, extensions.crypt(v_passcode, extensions.gen_salt('bf')))
    on conflict (room_id) do update set passcode_hash = excluded.passcode_hash;
  end if;

  update public.audience_room_access set expires_at = now()
  where room_id = p_room_id and expires_at > now();
end;
$$;

alter policy "audience read their room access" on public.audience_room_access
using (user_id = (select auth.uid()) and expires_at > now());

drop function private.active_room_passcode_hash(uuid);
alter table public.moderation_rules
  drop column entry_passcode_hash,
  drop column entry_passcode_entitlement_id;

-- Ended sessions are presenter history. Keep the waiting room usable before the
-- next presentation, and cap the audience feed to the admission lifetime so
-- a session left open by an offline presenter cannot expose indefinite history.
create or replace function private.can_read_audience_comment(
  p_room_id uuid, p_session_id uuid, p_created_at timestamptz
) returns boolean language sql stable security definer set search_path = '' as $$
  select p_created_at >= now() - interval '12 hours'
    and private.has_room_access(p_room_id)
    and case when p_session_id is not null then exists (
      select 1 from public.presentation_sessions s
      where s.id = p_session_id and s.room_id = p_room_id and s.ended_at is null
    ) else not exists (
      select 1 from public.presentation_sessions s
      where s.room_id = p_room_id and s.ended_at >= p_created_at
    ) end;
$$;
revoke all on function private.can_read_audience_comment(uuid, uuid, timestamptz) from public, anon;
grant execute on function private.can_read_audience_comment(uuid, uuid, timestamptz) to authenticated;

create index presentation_sessions_room_ended_idx
on public.presentation_sessions (room_id, ended_at) where ended_at is not null;

alter policy "room participants read approved comments" on public.comments
using (
  private.is_room_operator(room_id)
  or (status = 'approved' and private.can_read_audience_comment(room_id, presentation_session_id, created_at))
);

create or replace function public.toggle_comment_like(p_comment_id uuid, p_client_id text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_count int; v_voter_id text := (select auth.uid())::text;
begin
  if v_voter_id is null or not exists (
    select 1 from public.comments c
    where c.id = p_comment_id and c.status = 'approved' and (
      private.is_room_operator(c.room_id)
      or private.can_read_audience_comment(c.room_id, c.presentation_session_id, c.created_at)
    )
  ) then raise exception 'comment not available'; end if;
  insert into public.comment_likes(comment_id, client_id) values (p_comment_id, v_voter_id) on conflict do nothing;
  if found then
    update public.comments set likes_count = likes_count + 1 where id = p_comment_id returning likes_count into v_count;
  else
    delete from public.comment_likes where comment_id = p_comment_id and client_id = v_voter_id;
    update public.comments set likes_count = greatest(likes_count - 1, 0) where id = p_comment_id returning likes_count into v_count;
  end if;
  return v_count;
end;
$$;

create or replace function public.liked_comment_ids(p_room_id uuid, p_client_id text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select cl.comment_id from public.comment_likes cl
  join public.comments c on c.id = cl.comment_id
  where c.room_id = p_room_id and c.status = 'approved'
    and cl.client_id = (select auth.uid())::text
    and (private.is_room_operator(p_room_id)
      or private.can_read_audience_comment(p_room_id, c.presentation_session_id, c.created_at));
$$;

create or replace function public.report_content(
  p_room_id uuid,
  p_comment_id uuid default null,
  p_room_stamp_id uuid default null,
  p_reason text default 'other'
) returns void language plpgsql security definer set search_path = '' as $$
declare v_recent integer;
begin
  if not private.has_room_access(p_room_id) then raise exception 'join room first'; end if;
  if num_nonnulls(p_comment_id, p_room_stamp_id) <> 1 then raise exception 'invalid report target'; end if;
  if p_reason not in ('offensive', 'harassment', 'spam', 'other') then raise exception 'invalid report reason'; end if;

  if p_comment_id is not null and not exists (
    select 1 from public.comments c where c.id = p_comment_id and c.room_id = p_room_id and (
      private.is_room_operator(p_room_id) or (c.status = 'approved'
        and private.can_read_audience_comment(p_room_id, c.presentation_session_id, c.created_at))
    )
  ) then raise exception 'report target not found'; end if;
  if p_room_stamp_id is not null and not exists (
    select 1 from public.room_stamps where id = p_room_stamp_id and room_id = p_room_id
  ) then raise exception 'report target not found'; end if;

  select count(*) into v_recent from public.content_reports
   where reporter_id = (select auth.uid()) and created_at > now() - interval '1 minute';
  if v_recent >= 10 then raise exception 'too many reports'; end if;
  insert into public.content_reports(room_id, comment_id, room_stamp_id, reason, reporter_id)
  values (p_room_id, p_comment_id, p_room_stamp_id, p_reason, (select auth.uid()))
  on conflict do nothing;
end;
$$;

revoke execute on function public.report_content(uuid, uuid, uuid, text) from public, anon;
