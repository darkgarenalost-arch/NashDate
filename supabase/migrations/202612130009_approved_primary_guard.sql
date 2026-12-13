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
  if not exists(select 1 from public.user_photos ph where ph.storage_path=p_storage_paths[1]
    and ph.user_id=v_user and ph.moderation_status='approved') then
    raise exception 'An approved photo must remain primary';
  end if;
  update public.user_photos set display_order=display_order+3 where user_id=v_user and moderation_status in ('pending','approved');
  for v_index in 1..v_count loop
    update public.user_photos set display_order=v_index,is_primary=(v_index=1)
      where storage_path=p_storage_paths[v_index] and user_id=v_user;
  end loop;
end;
$$;
