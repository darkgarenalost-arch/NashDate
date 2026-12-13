-- Only Google-authenticated identities may activate a profile.
create function private.is_google_identity()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt()->'app_metadata'->>'provider') = 'google', false);
$$;

create or replace function private.require_primary_photo_before_activation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_status = 'active' and (
    not private.is_google_identity()
    or not exists (
      select 1 from public.user_photos ph
      where ph.user_id = new.id and ph.is_primary and ph.moderation_status = 'approved'
    )
  ) then
    new.account_status := 'incomplete';
  end if;
  return new;
end;
$$;

create function public.cancel_photo_reservation(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_primary boolean;
begin
  perform 1 from public.profiles where id=v_user for update;
  select is_primary into v_primary from public.user_photos
    where storage_path=p_storage_path and user_id=v_user and moderation_status='pending' for update;
  if not found then return; end if;
  if exists(select 1 from storage.objects where bucket_id='profile-photos' and name=p_storage_path) then
    raise exception 'Remove the uploaded file before cancelling its reservation';
  end if;
  delete from public.user_photos where storage_path=p_storage_path and user_id=v_user;
  if v_primary then
    update public.user_photos set is_primary=false where user_id=v_user and is_primary;
    update public.user_photos set is_primary=true where storage_path=(
      select storage_path from public.user_photos where user_id=v_user and moderation_status='approved'
      order by display_order limit 1
    );
  end if;
end;
$$;

grant execute on function public.cancel_photo_reservation(text) to authenticated;
