create function public.admin_activity_analytics(p_days integer default 30)
returns table(day date, registrations bigint, likes bigint, matches bigint,
  messages bigint, reports bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_days integer := greatest(7, least(coalesce(p_days, 30), 90));
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  with days as (
    select generate_series(current_date - (v_days - 1), current_date, interval '1 day')::date as day
  )
  select d.day,
    (select count(*) from public.profiles p where p.created_at >= d.day and p.created_at < d.day + 1),
    (select count(*) from public.likes l where l.created_at >= d.day and l.created_at < d.day + 1),
    (select count(*) from public.matches m where m.created_at >= d.day and m.created_at < d.day + 1),
    (select count(*) from public.messages m where m.created_at >= d.day and m.created_at < d.day + 1),
    (select count(*) from public.reports r where r.created_at >= d.day and r.created_at < d.day + 1)
  from days d order by d.day;
end;
$$;

revoke all on function public.admin_activity_analytics(integer) from public, anon, authenticated;
grant execute on function public.admin_activity_analytics(integer) to authenticated;
