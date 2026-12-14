-- Pre-match discovery may reveal the candidate's relationship intention, while
-- keeping every other private profile field behind the mutual-match RPC.
drop function if exists public.get_discovery_profiles_filtered(integer, integer, integer, text[], text[], text[], text[], text[]);

create function public.get_discovery_profiles_filtered(
  p_page integer default 0,
  p_min_age integer default 18,
  p_max_age integer default 99,
  p_professions text[] default '{}',
  p_education text[] default '{}',
  p_goals text[] default '{}',
  p_interests text[] default '{}',
  p_genders text[] default '{}'
)
returns table(
  public_user_id text,
  name_initial text,
  age integer,
  relationship_goal text,
  photo_paths text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_page integer := greatest(0, least(coalesce(p_page, 0), 1000));
begin
  if v_user is null or not private.member_is_eligible(v_user) then
    raise exception 'Eligible account required';
  end if;
  if coalesce(p_min_age, 18) < 18 or coalesce(p_max_age, 99) > 99
    or coalesce(p_min_age, 18) > coalesce(p_max_age, 99) then
    raise exception 'Invalid age filter';
  end if;

  return query
  select
    candidate.public_user_id,
    upper(left(candidate.first_name, 1)),
    date_part('year', age(current_date, candidate.date_of_birth))::integer,
    candidate.relationship_goal,
    coalesce((
      select array_agg(ph.storage_path order by ph.display_order)
      from public.user_photos ph
      where ph.user_id = candidate.id and ph.moderation_status = 'approved'
    ), '{}'::text[])
  from public.profiles candidate
  where candidate.id <> v_user
    and private.users_are_compatible(v_user, candidate.id)
    and not exists (
      select 1 from public.passes p
      where p.sender_id = v_user and p.receiver_id = candidate.id
    )
    and not exists (
      select 1 from public.likes l
      where l.sender_id = v_user and l.receiver_id = candidate.id
    )
    and not exists (
      select 1 from public.matches m
      where m.status = 'active'
        and ((m.user_one_id = v_user and m.user_two_id = candidate.id)
          or (m.user_two_id = v_user and m.user_one_id = candidate.id))
    )
    and date_part('year', age(current_date, candidate.date_of_birth))
      between coalesce(p_min_age, 18) and coalesce(p_max_age, 99)
    and (cardinality(coalesce(p_professions, '{}')) = 0 or candidate.profession = any(p_professions))
    and (cardinality(coalesce(p_education, '{}')) = 0 or candidate.education = any(p_education))
    and (cardinality(coalesce(p_goals, '{}')) = 0 or candidate.relationship_goal = any(p_goals))
    and (cardinality(coalesce(p_interests, '{}')) = 0 or candidate.interests && p_interests)
    and (cardinality(coalesce(p_genders, '{}')) = 0 or candidate.gender = any(p_genders))
  order by candidate.created_at desc, candidate.public_user_id
  limit 20 offset v_page * 20;
end;
$$;

revoke all on function public.get_discovery_profiles_filtered(integer, integer, integer, text[], text[], text[], text[], text[])
  from public, anon, authenticated;
grant execute on function public.get_discovery_profiles_filtered(integer, integer, integer, text[], text[], text[], text[], text[])
  to authenticated;
comment on function public.get_discovery_profiles_filtered(integer, integer, integer, text[], text[], text[], text[], text[])
  is 'Pre-match discovery returns only the public ID, first initial, age, relationship goal, and approved photo paths.';
