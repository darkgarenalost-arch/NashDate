-- Owner access is allowed during onboarding and for active members, but
-- suspended, banned, and deleted members cannot continue fetching photos.
create or replace function private.photo_owner_can_view(p_path text, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.user_photos ph
    join public.profiles p on p.id = ph.user_id
    where ph.storage_path = p_path and p.id = p_viewer
      and p.public_user_id = split_part(p_path, '/', 1)
      and p.account_status in ('incomplete', 'active')
  );
$$;
grant execute on function private.photo_owner_can_view(text, uuid) to authenticated;

drop policy if exists "eligible members view approved unblocked photos" on storage.objects;
create policy "members view own or eligible unblocked photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (
      private.photo_owner_can_view(name, (select auth.uid()))
      or private.photo_can_be_viewed(name, (select auth.uid()))
    )
  );
