-- Preserve pseudonymous audit attribution while allowing the actor's Auth
-- identity to be removed during account deletion.
alter table public.admin_audit_logs
  add column admin_public_user_id text;

update public.admin_audit_logs l
set admin_public_user_id = p.public_user_id
from public.profiles p
where p.id = l.admin_id and l.admin_public_user_id is null;

alter table public.admin_audit_logs alter column admin_id drop not null;
alter table public.admin_audit_logs drop constraint admin_audit_logs_admin_id_fkey;
alter table public.admin_audit_logs
  add constraint admin_audit_logs_admin_id_fkey
  foreign key (admin_id) references auth.users(id) on delete set null;

create function private.capture_audit_actor_public_id()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.admin_id is not null and new.admin_public_user_id is null then
    select p.public_user_id into new.admin_public_user_id
    from public.profiles p where p.id = new.admin_id;
  end if;
  return new;
end;
$$;

create trigger admin_audit_capture_actor
before insert on public.admin_audit_logs
for each row execute function private.capture_audit_actor_public_id();

create or replace function public.admin_list_audit_logs(p_page integer default 0)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  select jsonb_build_object(
    'action', l.action,
    'admin_public_user_id', coalesce(admin_profile.public_user_id, l.admin_public_user_id),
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

revoke all on function public.admin_list_audit_logs(integer) from public, anon, authenticated;
grant execute on function public.admin_list_audit_logs(integer) to authenticated;
