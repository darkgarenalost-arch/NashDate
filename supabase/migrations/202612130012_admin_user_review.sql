-- Server-authorized member search, account actions, and audit history.
-- No email, OAuth subject, or internal auth UUID is returned to the dashboard.
create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_roles r
    where r.user_id = auth.uid() and r.role in ('admin', 'moderator')
  ) and not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status in ('suspended', 'banned', 'deleted')
  );
$$;

create function public.admin_list_users(p_query text default '', p_page integer default 0)
returns table(public_user_id text, first_name text, account_status text,
  is_paused boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_query text := left(btrim(coalesce(p_query, '')), 80);
  v_offset integer := greatest(0, least(coalesce(p_page, 0), 10000)) * 50;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  select p.public_user_id, p.first_name, p.account_status, p.is_paused, p.created_at
  from public.profiles p
  where v_query = '' or p.public_user_id ilike '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    or p.first_name ilike '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by p.created_at desc, p.public_user_id
  limit 50 offset v_offset;
end;
$$;

create function public.admin_set_account_status(p_public_user_id text,
  p_account_status text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  if p_account_status not in ('active', 'suspended', 'banned') then raise exception 'Invalid account status'; end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'Admin note is too long'; end if;
  select id into v_user from public.profiles where public_user_id = p_public_user_id for update;
  if v_user is null or v_user = auth.uid() then raise exception 'Account unavailable'; end if;
  if p_account_status = 'active' and not exists (
    select 1 from public.profiles p join public.user_photos ph on ph.user_id = p.id
    where p.id = v_user and ph.is_primary and ph.moderation_status = 'approved'
  ) then raise exception 'An approved primary photo is required for reinstatement'; end if;
  update public.profiles set account_status = p_account_status where id = v_user;
  insert into public.admin_audit_logs(admin_id, action, target_user_id, details)
  values(auth.uid(), 'set_account_status', v_user,
    jsonb_build_object('account_status', p_account_status, 'note', left(coalesce(p_note, ''), 1000)));
end;
$$;

create function public.admin_list_audit_logs(p_page integer default 0)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  select jsonb_build_object(
    'action', l.action,
    'admin_public_user_id', admin_profile.public_user_id,
    'target_public_user_id', target_profile.public_user_id,
    'details', l.details,
    'created_at', l.created_at
  )
  from public.admin_audit_logs l
  left join public.profiles admin_profile on admin_profile.id = l.admin_id
  left join public.profiles target_profile on target_profile.id = l.target_user_id
  order by l.created_at desc
  limit 100 offset greatest(0, least(coalesce(p_page, 0), 10000)) * 100;
end;
$$;

revoke all on function public.admin_list_users(text, integer),
  public.admin_set_account_status(text, text, text), public.admin_list_audit_logs(integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_users(text, integer),
  public.admin_set_account_status(text, text, text), public.admin_list_audit_logs(integer)
  to authenticated;
