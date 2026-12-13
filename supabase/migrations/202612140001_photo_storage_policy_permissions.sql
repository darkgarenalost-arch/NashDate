-- Storage policies must not query user_photos directly: the table intentionally
-- grants no direct access to authenticated users. These narrowly scoped helpers
-- preserve that boundary while allowing Storage to verify a caller's own photo.
create or replace function private.photo_reserved_by_caller(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_photos ph
    where ph.storage_path = p_path
      and ph.user_id = (select auth.uid())
      and ph.moderation_status = 'pending'
  );
$$;

create or replace function private.photo_owned_by_caller(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_photos ph
    where ph.storage_path = p_path
      and ph.user_id = (select auth.uid())
  );
$$;

revoke all on function private.photo_reserved_by_caller(text) from public, anon, authenticated;
revoke all on function private.photo_owned_by_caller(text) from public, anon, authenticated;
grant execute on function private.photo_reserved_by_caller(text) to authenticated;
grant execute on function private.photo_owned_by_caller(text) to authenticated;

drop policy if exists "members upload reserved own photo" on storage.objects;
create policy "members upload reserved own photo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and private.photo_reserved_by_caller(name)
  );

drop policy if exists "members delete own photo objects" on storage.objects;
create policy "members delete own photo objects"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and private.photo_owned_by_caller(name)
  );
