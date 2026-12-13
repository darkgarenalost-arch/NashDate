-- Database-side rolling-window limits apply to RPCs and direct SQL paths alike.
create table private.action_attempts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  action_name text not null check (action_name in ('like','pass','message','report','photo')),
  created_at timestamptz not null default now()
);
create index action_attempts_lookup_idx on private.action_attempts(user_id, action_name, created_at desc);
revoke all on private.action_attempts from public, anon, authenticated;

create function private.enforce_action_rate_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_action text;
  v_max integer;
  v_window interval;
  v_count integer;
begin
  if v_user is null then raise exception 'Authenticated action required'; end if;
  v_action := case tg_table_name
    when 'likes' then 'like'
    when 'passes' then 'pass'
    when 'messages' then 'message'
    when 'reports' then 'report'
    when 'user_photos' then 'photo'
    else null
  end;
  if v_action is null then raise exception 'Unsupported rate-limited action'; end if;
  select limits.maximum, limits.window_size into v_max, v_window from (values
    ('like', 100, interval '1 hour'),
    ('pass', 200, interval '1 hour'),
    ('message', 30, interval '1 minute'),
    ('report', 10, interval '24 hours'),
    ('photo', 10, interval '24 hours')
  ) as limits(action_name, maximum, window_size) where limits.action_name=v_action;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text || ':' || v_action, 0));
  delete from private.action_attempts where user_id=v_user and action_name=v_action
    and created_at < now() - v_window;
  select count(*)::integer into v_count from private.action_attempts
    where user_id=v_user and action_name=v_action and created_at >= now() - v_window;
  if v_count >= v_max then raise exception 'Rate limit reached for %; try again later', v_action using errcode='P0001'; end if;
  insert into private.action_attempts(user_id,action_name) values(v_user,v_action);
  return new;
end;
$$;
revoke all on function private.enforce_action_rate_limit() from public, anon, authenticated;

create trigger likes_rate_limit before insert on public.likes
for each row execute function private.enforce_action_rate_limit();
create trigger passes_rate_limit before insert on public.passes
for each row execute function private.enforce_action_rate_limit();
create trigger messages_rate_limit before insert on public.messages
for each row execute function private.enforce_action_rate_limit();
create trigger reports_rate_limit before insert on public.reports
for each row execute function private.enforce_action_rate_limit();
create trigger photos_rate_limit before insert on public.user_photos
for each row execute function private.enforce_action_rate_limit();
