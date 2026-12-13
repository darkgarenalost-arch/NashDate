alter table public.reports add constraint reports_attachment_matches_type check (
  (report_type='photo' and photo_path is not null and message_id is null)
  or (report_type='message' and message_id is not null and photo_path is null)
  or (report_type not in ('photo','message') and photo_path is null and message_id is null)
);

create or replace function public.report_user(p_public_user_id text,p_report_type text,p_reason text,
  p_description text default null,p_photo_path text default null,p_message_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_reported uuid; v_report_id uuid;
begin
  select id into v_reported from public.profiles where public_user_id=p_public_user_id;
  if v_reported is null or v_reported=auth.uid() then raise exception 'Invalid report target'; end if;
  if p_report_type not in ('profile','photo','message','harassment','impersonation','fake_account','inappropriate_behaviour','other') then raise exception 'Invalid report type'; end if;
  if p_reason not in ('harassment','fake_profile','underage','inappropriate_content','spam','impersonation','safety_concern','other') then raise exception 'Invalid report reason'; end if;
  if p_report_type='photo' then
    if p_photo_path is null or not exists(select 1 from public.user_photos where user_id=v_reported and storage_path=p_photo_path) then
      raise exception 'Photo report target not found';
    end if;
  elsif p_photo_path is not null then raise exception 'Photo paths are allowed only for photo reports';
  end if;
  if p_report_type='message' then
    if p_message_id is null or not exists(
      select 1 from public.messages msg join public.matches m on m.public_match_id=msg.public_match_id
      where msg.id=p_message_id and msg.sender_public_user_id=p_public_user_id
        and (m.user_one_id=auth.uid() or m.user_two_id=auth.uid())
        and (m.user_one_id=v_reported or m.user_two_id=v_reported)
    ) then raise exception 'Message report target not found'; end if;
  elsif p_message_id is not null then raise exception 'Message IDs are allowed only for message reports';
  end if;
  insert into public.reports(reporter_id,reported_user_id,report_type,reason,description,photo_path,message_id)
  values(auth.uid(),v_reported,p_report_type,p_reason,nullif(btrim(p_description),''),p_photo_path,p_message_id)
  returning id into v_report_id;
  return v_report_id;
end;
$$;

create or replace function public.admin_issue_photo_review(p_report_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  select * into v_report from public.reports
    where id=p_report_id and report_type='photo' and photo_path is not null and status in ('open','reviewing');
  if not found or not exists(select 1 from public.user_photos where storage_path=v_report.photo_path) then
    raise exception 'Open photo report not found';
  end if;
  insert into public.admin_audit_logs(admin_id,action,target_user_id,details)
  values(auth.uid(),'read_reported_photo',v_report.reported_user_id,
    jsonb_build_object('report_id',v_report.id,'storage_path',v_report.photo_path));
  return v_report.photo_path;
end;
$$;

create or replace function public.admin_moderate_reported_photo(p_report_id uuid,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_report public.reports%rowtype; v_owner uuid; v_was_primary boolean; v_next text;
begin
  if not private.is_platform_admin() then raise exception 'Administrator access required'; end if;
  if p_action not in ('hide','restore') then raise exception 'Invalid photo action'; end if;
  select * into v_report from public.reports where id=p_report_id and report_type='photo' and photo_path is not null for update;
  if not found then raise exception 'Photo report not found'; end if;
  select user_id,is_primary into v_owner,v_was_primary from public.user_photos where storage_path=v_report.photo_path for update;
  if not found then raise exception 'Reported photo no longer exists'; end if;
  if p_action='hide' then
    update public.user_photos set moderation_status='hidden',is_primary=false where storage_path=v_report.photo_path;
    if v_was_primary then
      select storage_path into v_next from public.user_photos where user_id=v_owner and moderation_status='approved' order by display_order limit 1;
      if v_next is not null then update public.user_photos set is_primary=true where storage_path=v_next;
      else update public.profiles set account_status='incomplete' where id=v_owner and account_status='active'; end if;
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
