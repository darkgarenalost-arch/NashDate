-- Let a member undo their latest pass and let moderators/admins re-show a
-- profile by clearing pass decisions directed at that profile. Pass rows remain
-- private; both operations are authenticated, role checked where appropriate,
-- and profile visibility still obeys normal eligibility/block/filter rules.

create or replace function public.pass_profile(p_public_user_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_target uuid;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 0));
  select id into v_target from public.profiles where public_user_id = p_public_user_id;
  if v_target is null or v_target = v_me then raise exception 'Profile unavailable'; end if;

  -- Serialize passes against undo and admin re-show operations for either user.
  perform 1 from public.profiles where id in (v_me, v_target) order by id for update;
  if not private.users_are_compatible(v_me, v_target) then raise exception 'Profile unavailable'; end if;
  if exists (select 1 from public.likes where sender_id = v_me and receiver_id = v_target) then
    raise exception 'You already liked this profile';
  end if;
  insert into public.passes(sender_id, receiver_id) values (v_me, v_target) on conflict do nothing;
end;
$$;

create function public.undo_last_pass()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_target uuid;
  v_result jsonb;
begin
  if v_me is null or not private.member_is_eligible(v_me) then
    raise exception 'Eligible account required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 0));

  select receiver_id into v_target
  from public.passes
  where sender_id = v_me
  order by created_at desc, receiver_id desc
  limit 1;

  if v_target is null then return null; end if;

  -- Also serializes with pass_profile, which locks the same pair in UUID order.
  perform 1 from public.profiles where id in (v_me, v_target) order by id for update;
  if not private.users_are_compatible(v_me, v_target)
    or exists (select 1 from public.likes where sender_id = v_me and receiver_id = v_target)
    or exists (select 1 from public.matches m where m.status = 'active'
      and ((m.user_one_id = v_me and m.user_two_id = v_target)
        or (m.user_one_id = v_target and m.user_two_id = v_me)))
    or not exists (select 1 from public.user_photos ph
      where ph.user_id = v_target and ph.is_primary and ph.moderation_status = 'approved') then
    return null;
  end if;

  delete from public.passes where sender_id = v_me and receiver_id = v_target;
  if not found then return null; end if;

  select jsonb_build_object(
    'public_user_id', p.public_user_id,
    'name_initial', upper(left(p.first_name, 1)),
    'age', date_part('year', age(current_date, p.date_of_birth))::integer,
    'relationship_goal', p.relationship_goal,
    'photo_paths', coalesce((select jsonb_agg(ph.storage_path order by ph.display_order)
      from public.user_photos ph where ph.user_id = p.id and ph.moderation_status = 'approved'), '[]'::jsonb)
  ) into v_result
  from public.profiles p
  where p.id = v_target and private.member_is_eligible(p.id);

  return v_result;
end;
$$;

create function public.admin_reset_passes_for_user(p_public_user_id text, p_note text default '')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_target uuid;
  v_removed integer;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'Admin note is too long'; end if;

  select id into v_target
  from public.profiles
  where public_user_id = p_public_user_id and id <> auth.uid()
  for update;
  if v_target is null then raise exception 'Profile unavailable'; end if;

  delete from public.passes where receiver_id = v_target;
  get diagnostics v_removed = row_count;

  insert into public.admin_audit_logs(admin_id, action, target_user_id, details)
  values (auth.uid(), 'reshow_profile_to_passed_members', v_target,
    jsonb_build_object('pass_decisions_cleared', v_removed,
      'note', left(coalesce(p_note, ''), 1000)));

  return v_removed;
end;
$$;

revoke all on function public.undo_last_pass(),
  public.admin_reset_passes_for_user(text, text)
  from public, anon, authenticated;
grant execute on function public.undo_last_pass() to authenticated;
grant execute on function public.admin_reset_passes_for_user(text, text) to authenticated;

comment on function public.undo_last_pass() is
  'Deletes the authenticated member’s latest eligible pass and returns discovery-safe fields only.';
comment on function public.admin_reset_passes_for_user(text, text) is
  'Clears pass decisions targeting one profile and records the cleared count in the admin audit log.';
