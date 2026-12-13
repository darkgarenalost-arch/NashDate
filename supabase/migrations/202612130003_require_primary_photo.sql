-- An account cannot enter discovery until the required primary photo is approved.
create function private.require_primary_photo_before_activation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_status = 'active' and not exists (
    select 1 from public.user_photos ph
    where ph.user_id = new.id and ph.is_primary and ph.moderation_status = 'approved'
  ) then
    new.account_status := 'incomplete';
  end if;
  return new;
end;
$$;

create trigger profiles_require_primary_photo
before insert or update on public.profiles
for each row execute function private.require_primary_photo_before_activation();

update public.profiles p set account_status = 'incomplete'
where p.account_status = 'active' and not exists (
  select 1 from public.user_photos ph
  where ph.user_id = p.id and ph.is_primary and ph.moderation_status = 'approved'
);

create or replace function public.reserve_photo_slot()
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_public_id text; v_path text; v_order smallint;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select public_user_id into v_public_id from public.profiles
    where id = v_user and account_status in ('active', 'incomplete')
      and age_confirmed and residency_confirmed and terms_accepted_at is not null and privacy_accepted_at is not null
    for update;
  if v_public_id is null then raise exception 'Complete profile details and consent before uploading photos'; end if;
  select coalesce(max(display_order), 0) + 1 into v_order from public.user_photos
    where user_id = v_user and moderation_status in ('pending', 'approved');
  if v_order > 3 then raise exception 'You can upload at most three photos'; end if;
  v_path := v_public_id || '/' || gen_random_uuid()::text || '.webp';
  insert into public.user_photos(storage_path, user_id, display_order, is_primary)
  values (v_path, v_user, v_order, v_order = 1);
  return v_path;
end;
$$;

create or replace function public.finalize_photo_upload(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if not exists (select 1 from public.user_photos ph where ph.storage_path = p_storage_path
    and ph.user_id = v_user and ph.moderation_status = 'pending') then
    raise exception 'Photo reservation not found';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='profile-photos' and o.name=p_storage_path) then
    raise exception 'Uploaded photo object not found';
  end if;
  update public.user_photos set moderation_status = 'approved'
    where storage_path = p_storage_path and user_id = v_user;
  update public.profiles set account_status='active'
    where id=v_user and account_status='incomplete' and exists (
      select 1 from public.user_photos ph where ph.user_id=v_user and ph.is_primary and ph.moderation_status='approved'
    );
end;
$$;
