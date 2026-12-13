-- Moderators may read only a currently open/reviewing reported message.
create or replace function public.admin_reported_message(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype; v_message public.messages%rowtype;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  select * into v_report from public.reports
    where id=p_report_id and message_id is not null and status in ('open','reviewing') for update;
  if not found then raise exception 'Open message report not found'; end if;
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
revoke all on function private.is_platform_admin() from public, anon, authenticated;
revoke all on function public.admin_overview(), public.admin_list_reports(),
  public.admin_reported_message(uuid), public.admin_resolve_report(uuid,text,text,text)
  from public, anon;
grant execute on function public.admin_overview(), public.admin_list_reports(),
  public.admin_reported_message(uuid), public.admin_resolve_report(uuid,text,text,text)
  to authenticated;
