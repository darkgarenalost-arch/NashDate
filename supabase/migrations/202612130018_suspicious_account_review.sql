-- Give administrators a minimal review queue based on explainable activity signals.
-- This is advisory only: no account is auto-suspended or banned.
create index reports_account_open_idx
  on public.reports (reported_user_id, created_at desc)
  where status in ('open', 'reviewing');

create index likes_sender_recent_idx
  on public.likes (sender_id, created_at desc);

create function public.admin_list_suspicious_accounts(p_page integer default 0)
returns table(
  public_user_id text,
  first_name text,
  created_at timestamptz,
  open_reports bigint,
  likes_last_24h bigint,
  matching_long_bios bigint,
  reasons text[]
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  with candidates as (
    select p.id, p.public_user_id, p.first_name, p.created_at,
      coalesce(r.report_count, 0)::bigint as report_count,
      coalesce(l.like_count, 0)::bigint as like_count,
      coalesce(d.duplicate_count, 0)::bigint as duplicate_count
    from public.profiles p
    left join lateral (
      select count(*) as report_count
      from public.reports x
      where x.reported_user_id = p.id and x.status in ('open', 'reviewing')
    ) r on true
    left join lateral (
      select count(*) as like_count
      from public.likes x
      where x.sender_id = p.id and x.created_at >= now() - interval '24 hours'
    ) l on true
    left join lateral (
      select count(*) as duplicate_count
      from public.profiles x
      where x.id <> p.id and x.account_status = 'active'
        and char_length(btrim(p.bio)) >= 120
        and lower(btrim(x.bio)) = lower(btrim(p.bio))
        and x.gender = p.gender and x.date_of_birth = p.date_of_birth
    ) d on true
    where p.account_status in ('active', 'incomplete')
      and (coalesce(r.report_count, 0) >= 2
        or coalesce(l.like_count, 0) >= 80
        or coalesce(d.duplicate_count, 0) > 0)
  )
  select c.public_user_id, c.first_name, c.created_at,
    c.report_count, c.like_count, c.duplicate_count,
    array_remove(array[
      case when c.report_count >= 2 then 'Multiple open reports' end,
      case when c.like_count >= 80 then 'High like volume in the last 24 hours' end,
      case when c.duplicate_count > 0 then 'Long biography repeated on a profile with the same gender and date of birth' end
    ], null)::text[]
  from candidates c
  order by (c.report_count * 10 + c.duplicate_count * 5 + case when c.like_count >= 80 then 1 else 0 end) desc,
    c.created_at desc
  limit 50 offset greatest(0, least(coalesce(p_page, 0), 10000)) * 50;
end;
$$;

revoke all on function public.admin_list_suspicious_accounts(integer) from public, anon, authenticated;
grant execute on function public.admin_list_suspicious_accounts(integer) to authenticated;
