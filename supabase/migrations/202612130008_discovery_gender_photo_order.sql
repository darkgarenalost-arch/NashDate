-- Discovery gender filters return no extra fields; the mutual preference check remains mandatory.
create function public.get_discovery_profiles_filtered(p_page integer default 0,
  p_min_age integer default 18, p_max_age integer default 99,
  p_professions text[] default '{}', p_education text[] default '{}',
  p_goals text[] default '{}', p_interests text[] default '{}', p_genders text[] default '{}')
returns table(public_user_id text, name_initial text, age integer, photo_paths text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_page integer := greatest(0, least(coalesce(p_page, 0), 1000));
begin
  if v_user is null or not private.member_is_eligible(v_user) then raise exception 'Eligible account required'; end if;
  if coalesce(p_min_age,18) < 18 or coalesce(p_max_age,99) > 99 or p_min_age > p_max_age then raise exception 'Invalid age filter'; end if;
  return query
  select candidate.public_user_id, upper(left(candidate.first_name, 1)),
    date_part('year', age(current_date, candidate.date_of_birth))::integer,
    coalesce((select array_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id=candidate.id and ph.moderation_status='approved'), '{}'::text[])
  from public.profiles candidate
  where candidate.id <> v_user and private.users_are_compatible(v_user,candidate.id)
    and not exists(select 1 from public.passes p where p.sender_id=v_user and p.receiver_id=candidate.id)
    and not exists(select 1 from public.likes l where l.sender_id=v_user and l.receiver_id=candidate.id)
    and not exists(select 1 from public.matches m where m.status='active'
      and ((m.user_one_id=v_user and m.user_two_id=candidate.id) or (m.user_two_id=v_user and m.user_one_id=candidate.id)))
    and date_part('year', age(current_date,candidate.date_of_birth)) between coalesce(p_min_age,18) and coalesce(p_max_age,99)
    and (cardinality(coalesce(p_professions,'{}'))=0 or candidate.profession=any(p_professions))
    and (cardinality(coalesce(p_education,'{}'))=0 or candidate.education=any(p_education))
    and (cardinality(coalesce(p_goals,'{}'))=0 or candidate.relationship_goal=any(p_goals))
    and (cardinality(coalesce(p_interests,'{}'))=0 or candidate.interests && p_interests)
    and (cardinality(coalesce(p_genders,'{}'))=0 or candidate.gender=any(p_genders))
  order by candidate.created_at desc,candidate.public_user_id
  limit 20 offset v_page*20;
end;
$$;
revoke all on function public.get_discovery_profiles_filtered(integer,integer,integer,text[],text[],text[],text[],text[])
  from public,anon,authenticated;
grant execute on function public.get_discovery_profiles_filtered(integer,integer,integer,text[],text[],text[],text[],text[])
  to authenticated;

create or replace function public.reorder_photos(p_storage_paths text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_count integer; v_index integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform 1 from public.profiles where id=v_user for update;
  v_count := cardinality(coalesce(p_storage_paths,'{}'::text[]));
  if v_count not between 1 and 3 then raise exception 'Provide one to three photos'; end if;
  if v_count <> cardinality(array(select distinct unnest(p_storage_paths))) then raise exception 'Duplicate photo path'; end if;
  if v_count <> (select count(*) from public.user_photos where user_id=v_user and moderation_status in ('pending','approved')) then raise exception 'Photo list is incomplete'; end if;
  if exists(select 1 from unnest(p_storage_paths) p(path) where not exists(
    select 1 from public.user_photos ph where ph.storage_path=p.path and ph.user_id=v_user and ph.moderation_status in ('pending','approved')
  )) then raise exception 'Photo not found'; end if;
  update public.user_photos set display_order=display_order+3 where user_id=v_user and moderation_status in ('pending','approved');
  for v_index in 1..v_count loop
    update public.user_photos set display_order=v_index,is_primary=(v_index=1)
      where storage_path=p_storage_paths[v_index] and user_id=v_user;
  end loop;
end;
$$;

create or replace function public.set_primary_photo(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_paths text[]; v_count integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform 1 from public.profiles where id=v_user for update;
  if not exists(select 1 from public.user_photos where storage_path=p_storage_path and user_id=v_user and moderation_status='approved') then
    raise exception 'Approved photo not found';
  end if;
  select array_agg(storage_path order by display_order) into v_paths from public.user_photos
    where user_id=v_user and moderation_status in ('pending','approved');
  v_paths := array_prepend(p_storage_path,array_remove(v_paths,p_storage_path));
  perform public.reorder_photos(v_paths);
end;
$$;

create or replace function public.remove_photo(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_count integer; v_paths text[];
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform 1 from public.profiles where id=v_user for update;
  select count(*) into v_count from public.user_photos where user_id=v_user and moderation_status in ('pending','approved');
  if not exists(select 1 from public.user_photos where storage_path=p_storage_path and user_id=v_user) then raise exception 'Photo not found'; end if;
  if v_count <= 1 then raise exception 'A primary profile photo is required'; end if;
  delete from public.user_photos where storage_path=p_storage_path and user_id=v_user;
  select array_agg(storage_path order by display_order) into v_paths from public.user_photos
    where user_id=v_user and moderation_status in ('pending','approved');
  perform public.reorder_photos(v_paths);
end;
$$;
