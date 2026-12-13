-- Pausing hides a member from new discovery but preserves their existing
-- mutual matches and conversations. Suspended/banned users lose those reads.
create function private.member_is_active(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.account_status = 'active'
      and p.age_confirmed and p.residency_confirmed
      and p.terms_accepted_at is not null and p.privacy_accepted_at is not null
      and p.date_of_birth <= (current_date - interval '18 years')::date
  );
$$;
revoke all on function private.member_is_active(uuid) from public, anon, authenticated;
grant execute on function private.member_is_active(uuid) to authenticated;

create or replace function private.photo_can_be_viewed(p_path text, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_photos ph
    join public.profiles candidate on candidate.id = ph.user_id
    where ph.storage_path = p_path and ph.moderation_status = 'approved'
      and private.member_is_active(candidate.id) and private.member_is_active(p_viewer)
      and not private.is_blocked(candidate.id, p_viewer)
      and (
        (not candidate.is_paused and not exists (
          select 1 from public.profiles viewer where viewer.id = p_viewer and viewer.is_paused
        ))
        or exists (
          select 1 from public.matches m where m.status = 'active'
            and ((m.user_one_id = candidate.id and m.user_two_id = p_viewer)
              or (m.user_two_id = candidate.id and m.user_one_id = p_viewer))
        )
      )
  );
$$;
revoke all on function private.photo_can_be_viewed(text, uuid) from public, anon, authenticated;
grant execute on function private.photo_can_be_viewed(text, uuid) to authenticated;

drop policy if exists "matched participants can read messages" on public.messages;
create policy "active matched participants can read messages"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.public_match_id = messages.public_match_id and m.status = 'active'
        and (m.user_one_id = (select auth.uid()) or m.user_two_id = (select auth.uid()))
        and private.member_is_active(m.user_one_id) and private.member_is_active(m.user_two_id)
        and not private.is_blocked(m.user_one_id, m.user_two_id)
    )
  );

create or replace function public.get_profile_details(p_public_user_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_target uuid; v_result jsonb;
begin
  if v_me is null or not private.member_is_active(v_me) then raise exception 'Active account required'; end if;
  select id into v_target from public.profiles where public_user_id = p_public_user_id;
  if v_target is null or v_target = v_me or private.is_blocked(v_me, v_target) then raise exception 'Profile unavailable'; end if;
  if not exists (select 1 from public.matches m where m.status = 'active'
    and ((m.user_one_id = v_me and m.user_two_id = v_target) or (m.user_one_id = v_target and m.user_two_id = v_me))) then
    raise exception 'An active mutual match is required';
  end if;
  select jsonb_build_object(
    'public_user_id', p.public_user_id, 'first_name', p.first_name,
    'age', date_part('year', age(current_date, p.date_of_birth))::integer,
    'gender', p.gender, 'profession', p.profession, 'education', p.education,
    'relationship_goal', p.relationship_goal, 'bio', p.bio, 'interests', p.interests,
    'photo_paths', coalesce((select jsonb_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id = p.id and ph.moderation_status = 'approved'), '[]'::jsonb)
  ) into v_result from public.profiles p where p.id = v_target and private.member_is_active(p.id);
  if v_result is null then raise exception 'Profile unavailable'; end if;
  return v_result;
end;
$$;

create or replace function public.list_matches()
returns table(match_id uuid, public_user_id text, first_name text, age integer,
  profession text, education text, relationship_goal text, bio text, interests text[], photo_paths text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null or not private.member_is_active(v_me) then raise exception 'Active account required'; end if;
  return query
  select m.public_match_id, p.public_user_id, p.first_name,
    date_part('year', age(current_date, p.date_of_birth))::integer,
    p.profession, p.education, p.relationship_goal, p.bio, p.interests,
    coalesce((select array_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id = p.id and ph.moderation_status = 'approved'), '{}'::text[])
  from public.matches m
  join public.profiles p on p.id = case when m.user_one_id = v_me then m.user_two_id else m.user_one_id end
  where m.status = 'active' and (m.user_one_id = v_me or m.user_two_id = v_me)
    and private.member_is_active(p.id) and not private.is_blocked(v_me, p.id)
  order by m.created_at desc;
end;
$$;

create or replace function public.send_message(p_match_id uuid, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_public_id text; v_message_id uuid;
begin
  if char_length(btrim(p_message)) not between 1 and 2000 then raise exception 'Message must be between 1 and 2000 characters'; end if;
  select p.public_user_id into v_public_id from public.profiles p
    where p.id = auth.uid() and private.member_is_active(p.id);
  if v_public_id is null then raise exception 'Active account required'; end if;
  if not exists (select 1 from public.matches m where m.public_match_id = p_match_id and m.status = 'active'
    and (m.user_one_id = auth.uid() or m.user_two_id = auth.uid())
    and private.member_is_active(m.user_one_id) and private.member_is_active(m.user_two_id)
    and not private.is_blocked(m.user_one_id, m.user_two_id)) then raise exception 'Active match required to message'; end if;
  insert into public.messages(public_match_id, sender_public_user_id, message_text)
    values(p_match_id, v_public_id, btrim(p_message)) returning id into v_message_id;
  return v_message_id;
end;
$$;

create or replace function public.mark_match_read(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_public_id text;
begin
  select public_user_id into v_public_id from public.profiles
    where id = auth.uid() and private.member_is_active(id);
  if v_public_id is null or not exists (
    select 1 from public.matches m where m.public_match_id = p_match_id and m.status = 'active'
      and (m.user_one_id = auth.uid() or m.user_two_id = auth.uid())
      and private.member_is_active(m.user_one_id) and private.member_is_active(m.user_two_id)
      and not private.is_blocked(m.user_one_id, m.user_two_id)
  ) then raise exception 'Active match required'; end if;
  update public.messages set read_at = now() where public_match_id = p_match_id
    and sender_public_user_id <> v_public_id and read_at is null;
end;
$$;
