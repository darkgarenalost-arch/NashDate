-- Minimal server-authorized moderation actions. Role assignment is owner-operated.
create function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_roles r
    where r.user_id = auth.uid() and r.role in ('admin', 'moderator')
  );
$$;

create function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return jsonb_build_object(
    'registrations', (select count(*) from public.profiles),
    'active_profiles', (select count(*) from public.profiles where account_status='active' and not is_paused),
    'suspended_profiles', (select count(*) from public.profiles where account_status='suspended'),
    'banned_profiles', (select count(*) from public.profiles where account_status='banned'),
    'matches', (select count(*) from public.matches where status='active'),
    'likes', (select count(*) from public.likes),
    'messages', (select count(*) from public.messages),
    'open_reports', (select count(*) from public.reports where status in ('open','reviewing'))
  );
end;
$$;

create function public.admin_list_reports()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  return query
  select jsonb_build_object(
    'report_id', r.id,
    'reported_public_user_id', target.public_user_id,
    'reported_first_name', target.first_name,
    'reporter_public_user_id', reporter.public_user_id,
    'report_type', r.report_type,
    'reason', r.reason,
    'description', r.description,
    'photo_reported', r.photo_path is not null,
    'message_reported', r.message_id is not null,
    'status', r.status,
    'created_at', r.created_at,
    'resolved_at', r.resolved_at
  )
  from public.reports r
  join public.profiles target on target.id=r.reported_user_id
  join public.profiles reporter on reporter.id=r.reporter_id
  order by case when r.status='open' then 0 when r.status='reviewing' then 1 else 2 end, r.created_at desc
  limit 200;
end;
$$;

create function public.admin_reported_message(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype; v_message public.messages%rowtype;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  select * into v_report from public.reports where id=p_report_id and message_id is not null for update;
  if not found then raise exception 'Message report not found'; end if;
  select * into v_message from public.messages where id=v_report.message_id;
  if not found then raise exception 'Reported message is no longer available'; end if;
  insert into public.admin_audit_logs(admin_id, action, target_user_id, details)
  values(auth.uid(), 'read_reported_message', v_report.reported_user_id,
    jsonb_build_object('report_id', v_report.id, 'message_id', v_message.id));
  return jsonb_build_object('message_text', v_message.message_text,
    'sender_public_user_id', v_message.sender_public_user_id, 'created_at', v_message.created_at,
    'reported_public_user_id', (select public_user_id from public.profiles where id=v_report.reported_user_id));
end;
$$;

create function public.admin_resolve_report(p_report_id uuid, p_status text,
  p_account_action text default 'none', p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype; v_new_account_status text;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('reviewing','resolved','dismissed') then raise exception 'Invalid report status'; end if;
  if p_account_action not in ('none','suspend','ban','reinstate') then raise exception 'Invalid account action'; end if;
  if char_length(coalesce(p_note,'')) > 1000 then raise exception 'Review note is too long'; end if;
  select * into v_report from public.reports where id=p_report_id for update;
  if not found then raise exception 'Report not found'; end if;
  update public.reports set status=p_status,
    resolved_at=case when p_status in ('resolved','dismissed') then now() else null end
  where id=p_report_id;
  if p_account_action <> 'none' then
    v_new_account_status := case p_account_action
      when 'suspend' then 'suspended' when 'ban' then 'banned' else 'active' end;
    update public.profiles set account_status=v_new_account_status
      where id=v_report.reported_user_id;
    if not found then raise exception 'Reported account no longer exists'; end if;
  end if;
  insert into public.admin_audit_logs(admin_id, action, target_user_id, details)
  values(auth.uid(), 'resolve_report', v_report.reported_user_id,
    jsonb_build_object('report_id',v_report.id,'report_status',p_status,
      'account_action',p_account_action,'note',left(coalesce(p_note,''),1000)));
end;
$$;

revoke all on function public.admin_overview(), public.admin_list_reports(),
  public.admin_reported_message(uuid), public.admin_resolve_report(uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.admin_overview(), public.admin_list_reports(),
  public.admin_reported_message(uuid), public.admin_resolve_report(uuid,text,text,text)
  to authenticated;
