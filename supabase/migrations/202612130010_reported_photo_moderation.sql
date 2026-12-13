create function public.admin_issue_photo_review(p_report_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  select * into v_report from public.reports
    where id=p_report_id and photo_path is not null and status in ('open','reviewing');
  if not found or not exists(select 1 from public.user_photos where storage_path=v_report.photo_path) then
    raise exception 'Open photo report not found';
  end if;
  insert into public.admin_audit_logs(admin_id,action,target_user_id,details)
  values(auth.uid(),'read_reported_photo',v_report.reported_user_id,
    jsonb_build_object('report_id',v_report.id,'storage_path',v_report.photo_path));
  return v_report.photo_path;
end;
$$;

create function public.admin_moderate_reported_photo(p_report_id uuid,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype; v_owner uuid; v_was_primary boolean; v_next text;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  if p_action not in ('hide','restore') then raise exception 'Invalid photo action'; end if;
  select * into v_report from public.reports where id=p_report_id and photo_path is not null for update;
  if not found then raise exception 'Photo report not found'; end if;
  select user_id,is_primary into v_owner,v_was_primary from public.user_photos where storage_path=v_report.photo_path for update;
  if not found then raise exception 'Reported photo no longer exists'; end if;

  if p_action='hide' then
    update public.user_photos set moderation_status='hidden',is_primary=false where storage_path=v_report.photo_path;
    if v_was_primary then
      select storage_path into v_next from public.user_photos where user_id=v_owner and moderation_status='approved'
        order by display_order limit 1;
      if v_next is not null then
        update public.user_photos set is_primary=true where storage_path=v_next;
      else
        update public.profiles set account_status='incomplete' where id=v_owner and account_status='active';
      end if;
    end if;
  else
    update public.user_photos set moderation_status='approved' where storage_path=v_report.photo_path;
    if not exists(select 1 from public.user_photos where user_id=v_owner and is_primary and moderation_status='approved') then
      update public.user_photos set is_primary=true where storage_path=v_report.photo_path;
      update public.profiles set account_status='active' where id=v_owner and account_status='incomplete';
    end if;
  end if;
  insert into public.admin_audit_logs(admin_id,action,target_user_id,details)
  values(auth.uid(),case p_action when 'hide' then 'hide_reported_photo' else 'restore_reported_photo' end,
    v_owner,jsonb_build_object('report_id',v_report.id,'storage_path',v_report.photo_path));
end;
$$;

revoke all on function public.admin_issue_photo_review(uuid),public.admin_moderate_reported_photo(uuid,text)
  from public,anon,authenticated;
grant execute on function public.admin_issue_photo_review(uuid),public.admin_moderate_reported_photo(uuid,text)
  to authenticated;
