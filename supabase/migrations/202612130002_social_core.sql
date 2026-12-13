-- NashDate profile completion, private photos, discovery and social actions.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.user_photos (
  storage_path text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_order smallint not null check (display_order between 1 and 6),
  is_primary boolean not null default false,
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected', 'hidden')),
  created_at timestamptz not null default now()
);
create unique index user_photos_active_order_uq on public.user_photos(user_id, display_order)
  where moderation_status in ('pending', 'approved');
create unique index user_photos_one_primary_uq on public.user_photos(user_id)
  where is_primary and moderation_status in ('pending', 'approved');

create table public.likes (
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sender_id, receiver_id),
  check (sender_id <> receiver_id)
);
create index likes_receiver_idx on public.likes(receiver_id, created_at desc);

create table public.passes (
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sender_id, receiver_id),
  check (sender_id <> receiver_id)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  public_match_id uuid not null unique default gen_random_uuid(),
  user_one_id uuid not null references public.profiles(id) on delete cascade,
  user_two_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'unmatched', 'blocked')),
  created_at timestamptz not null default now(),
  unmatched_at timestamptz,
  check (user_one_id < user_two_id)
);
create unique index matches_pair_uq on public.matches(user_one_id, user_two_id);
create index matches_user_one_idx on public.matches(user_one_id, status, created_at desc);
create index matches_user_two_idx on public.matches(user_two_id, status, created_at desc);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks(blocked_id, blocker_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  public_match_id uuid not null references public.matches(public_match_id) on delete cascade,
  sender_public_user_id text not null references public.profiles(public_user_id) on delete cascade,
  message_text text not null check (char_length(btrim(message_text)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index messages_conversation_idx on public.messages(public_match_id, created_at desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  report_type text not null check (report_type in ('profile', 'photo', 'message', 'harassment', 'impersonation', 'fake_account', 'inappropriate_behaviour', 'other')),
  reason text not null check (reason in ('harassment', 'fake_profile', 'underage', 'inappropriate_content', 'spam', 'impersonation', 'safety_concern', 'other')),
  description text check (char_length(description) <= 2000),
  photo_path text,
  message_id uuid references public.messages(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (reporter_id <> reported_user_id)
);
create index reports_queue_idx on public.reports(status, created_at desc);

create table public.verification_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  verification_type text not null check (verification_type in ('selfie')),
  verification_status text not null default 'not_started' check (verification_status in ('not_started', 'pending', 'verified', 'rejected')),
  provider_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, verification_type)
);

create table public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'moderator')),
  created_at timestamptz not null default now()
);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  admin_id uuid not null references auth.users(id),
  action text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_idx on public.admin_audit_logs(created_at desc);

alter table public.user_photos enable row level security;
alter table public.likes enable row level security;
alter table public.passes enable row level security;
alter table public.matches enable row level security;
alter table public.blocks enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;
alter table public.verification_records enable row level security;
alter table public.admin_roles enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.user_photos, public.likes, public.passes, public.matches, public.blocks,
  public.reports, public.verification_records, public.admin_roles, public.admin_audit_logs
  from public, anon, authenticated;
revoke all on public.messages from public, anon, authenticated;
grant select on public.messages to authenticated;

create function private.is_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

create function private.member_is_eligible(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.account_status = 'active' and not p.is_paused
      and p.age_confirmed and p.residency_confirmed
      and p.terms_accepted_at is not null and p.privacy_accepted_at is not null
      and p.date_of_birth <= (current_date - interval '18 years')::date
  );
$$;

create function private.users_are_compatible(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles a join public.profiles b on b.id = p_b
    where a.id = p_a and private.member_is_eligible(a.id) and private.member_is_eligible(b.id)
      and not private.is_blocked(a.id, b.id)
      and (a.gender_preferences @> array[b.gender] or 'Everyone' = any(a.gender_preferences))
      and (b.gender_preferences @> array[a.gender] or 'Everyone' = any(b.gender_preferences))
  );
$$;

grant execute on function private.is_blocked(uuid, uuid),
  private.member_is_eligible(uuid), private.users_are_compatible(uuid, uuid)
  to authenticated;

create policy "matched participants can read messages"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.matches m
      join public.profiles me on me.id = (select auth.uid())
      where m.public_match_id = messages.public_match_id and m.status = 'active'
        and (m.user_one_id = me.id or m.user_two_id = me.id)
        and not private.is_blocked(m.user_one_id, m.user_two_id)
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/webp'];

create function private.photo_owner(p_path text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.public_user_id = split_part(p_path, '/', 1)
  limit 1;
$$;

create function private.photo_can_be_viewed(p_path text, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_photos ph
    where ph.storage_path = p_path and ph.moderation_status = 'approved'
      and private.member_is_eligible(ph.user_id) and private.member_is_eligible(p_viewer)
      and not private.is_blocked(ph.user_id, p_viewer)
  );
$$;

grant execute on function private.photo_owner(text), private.photo_can_be_viewed(text, uuid)
  to authenticated;

create policy "members upload reserved own photo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and exists (
      select 1 from public.user_photos ph
      where ph.storage_path = name and ph.user_id = (select auth.uid())
        and ph.moderation_status = 'pending'
    )
  );
create policy "eligible members view approved unblocked photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (
      private.photo_owner(name) = (select auth.uid())
      or private.photo_can_be_viewed(name, (select auth.uid()))
    )
  );
create policy "members delete own photo objects"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and exists (
      select 1 from public.user_photos ph
      where ph.storage_path = name and ph.user_id = (select auth.uid())
    )
  );

create function public.complete_profile(p_profile jsonb, p_age_confirmed boolean,
  p_residency_confirmed boolean, p_terms_accepted boolean, p_privacy_accepted boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_birth date;
  v_first_name text := btrim(p_profile->>'first_name');
  v_gender text := p_profile->>'gender';
  v_preferences text[];
  v_interests text[];
  v_profession text := p_profile->>'profession';
  v_education text := p_profile->>'education';
  v_goal text := p_profile->>'relationship_goal';
  v_bio text := coalesce(p_profile->>'bio', '');
  v_status text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not p_age_confirmed or not p_residency_confirmed or not p_terms_accepted or not p_privacy_accepted then
    raise exception 'Age, Nashik residency and both policies must be confirmed';
  end if;
  begin v_birth := (p_profile->>'date_of_birth')::date;
  exception when others then raise exception 'Enter a valid date of birth'; end;
  if v_birth > (current_date - interval '18 years')::date then raise exception 'You must be at least 18'; end if;
  if v_first_name is null or char_length(v_first_name) not between 1 and 50 then raise exception 'Enter a valid first name'; end if;
  if v_gender not in ('Woman', 'Man', 'Non-binary', 'Other') then raise exception 'Choose a valid gender'; end if;
  if v_profession not in ('Student', 'Business owner', 'Working professional', 'IT / Software', 'Healthcare', 'Education', 'Government employee', 'Freelancer', 'Other') then raise exception 'Choose a valid profession'; end if;
  if v_education not in ('High school', 'Diploma', 'Undergraduate', 'Postgraduate', 'Other') then raise exception 'Choose a valid education level'; end if;
  if v_goal not in ('Casual', 'Long-term', 'Intimacy, no commitment') then raise exception 'Choose a valid relationship intention'; end if;
  if char_length(v_bio) > 500 then raise exception 'Biography is too long'; end if;

  select coalesce(array_agg(value), '{}'::text[]) into v_preferences
    from jsonb_array_elements_text(coalesce(p_profile->'gender_preferences', '[]'::jsonb)) as t(value);
  select coalesce(array_agg(value), '{}'::text[]) into v_interests
    from jsonb_array_elements_text(coalesce(p_profile->'interests', '[]'::jsonb)) as t(value);
  if cardinality(v_preferences) not between 1 and 4 or
    exists (select 1 from unnest(v_preferences) x where x not in ('Woman', 'Man', 'Non-binary', 'Other', 'Everyone')) then
    raise exception 'Choose at least one valid discovery preference';
  end if;
  if cardinality(v_preferences) <> cardinality(array(select distinct unnest(v_preferences))) then raise exception 'Duplicate discovery preference'; end if;
  if cardinality(v_interests) > 10 then raise exception 'Choose no more than ten interests'; end if;
  if exists (select 1 from unnest(v_interests) x where x not in ('Hiking', 'Music', 'Food', 'Fitness', 'Books', 'Travel', 'Movies', 'Photography', 'Cafes', 'Art', 'Gaming', 'Nature', 'Volunteering', 'Running', 'Cooking', 'Cricket', 'Yoga', 'Pets', 'Theatre', 'Spirituality')) then
    raise exception 'Choose interests from the available list';
  end if;
  if char_length(v_bio) > 0 then v_bio := btrim(v_bio); end if;

  select account_status into v_status from public.profiles where id = v_user for update;
  if v_status in ('suspended', 'banned', 'deleted') then raise exception 'This account cannot be activated'; end if;

  insert into public.profiles (
    id, first_name, date_of_birth, gender, gender_preferences, profession,
    education, relationship_goal, bio, interests, age_confirmed,
    residency_confirmed, residency_confirmed_at, terms_version, terms_accepted_at,
    privacy_version, privacy_accepted_at, account_status
  ) values (
    v_user, v_first_name, v_birth, v_gender, v_preferences, v_profession,
    v_education, v_goal, v_bio, v_interests, true, true, now(), '1.0', now(), '1.0', now(), 'active'
  ) on conflict (id) do update set
    first_name = excluded.first_name, date_of_birth = excluded.date_of_birth,
    gender = excluded.gender, gender_preferences = excluded.gender_preferences,
    profession = excluded.profession, education = excluded.education,
    relationship_goal = excluded.relationship_goal, bio = excluded.bio,
    interests = excluded.interests, age_confirmed = true,
    residency_confirmed = true, residency_confirmed_at = now(),
    terms_version = '1.0', terms_accepted_at = now(),
    privacy_version = '1.0', privacy_accepted_at = now(),
    account_status = case when public.profiles.account_status = 'incomplete' then 'active' else public.profiles.account_status end;
  return (select public_user_id from public.profiles where id = v_user);
end;
$$;

create function public.reserve_photo_slot()
returns text language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_public_id text; v_path text; v_order smallint;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select public_user_id into v_public_id from public.profiles where id = v_user and account_status = 'active' for update;
  if v_public_id is null then raise exception 'Complete your profile before uploading photos'; end if;
  select coalesce(max(display_order), 0) + 1 into v_order from public.user_photos
    where user_id = v_user and moderation_status in ('pending', 'approved');
  if v_order > 3 then raise exception 'You can upload at most three photos'; end if;
  v_path := v_public_id || '/' || gen_random_uuid()::text || '.webp';
  insert into public.user_photos(storage_path, user_id, display_order, is_primary)
  values (v_path, v_user, v_order, v_order = 1);
  return v_path;
end;
$$;

create function public.finalize_photo_upload(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_photos ph where ph.storage_path = p_storage_path
    and ph.user_id = auth.uid() and ph.moderation_status = 'pending') then
    raise exception 'Photo reservation not found';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='profile-photos' and o.name=p_storage_path) then
    raise exception 'Uploaded photo object not found';
  end if;
  update public.user_photos set moderation_status = 'approved'
    where storage_path = p_storage_path and user_id = auth.uid();
end;
$$;

create function public.reorder_photos(p_storage_paths text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_count integer; v_index integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform 1 from public.profiles where id=v_user for update;
  v_count := cardinality(coalesce(p_storage_paths, '{}'::text[]));
  if v_count not between 1 and 3 then raise exception 'Provide one to three photos'; end if;
  if v_count <> cardinality(array(select distinct unnest(p_storage_paths))) then raise exception 'Duplicate photo path'; end if;
  if v_count <> (select count(*) from public.user_photos where user_id=v_user
    and moderation_status in ('pending','approved')) then raise exception 'Photo list is incomplete'; end if;
  if exists (select 1 from unnest(p_storage_paths) p(path)
    where not exists (select 1 from public.user_photos ph where ph.storage_path=p.path and ph.user_id=v_user
      and ph.moderation_status in ('pending','approved'))) then raise exception 'Photo not found'; end if;
  update public.user_photos set display_order=display_order+3 where user_id=v_user
    and moderation_status in ('pending','approved');
  for v_index in 1..v_count loop
    update public.user_photos set display_order=v_index where storage_path=p_storage_paths[v_index] and user_id=v_user;
  end loop;
end;
$$;

create function public.remove_photo(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_count integer; v_was_primary boolean; v_next text;
begin
  perform 1 from public.profiles where id = v_user for update;
  select count(*) into v_count from public.user_photos where user_id = v_user and moderation_status in ('pending', 'approved');
  select is_primary into v_was_primary from public.user_photos where storage_path = p_storage_path and user_id = v_user for update;
  if not found then raise exception 'Photo not found'; end if;
  if v_count <= 1 then raise exception 'A primary profile photo is required'; end if;
  delete from public.user_photos where storage_path = p_storage_path and user_id = v_user;
  if v_was_primary then
    select storage_path into v_next from public.user_photos where user_id = v_user and moderation_status = 'approved' order by display_order limit 1;
    if v_next is not null then update public.user_photos set is_primary = true where storage_path = v_next; end if;
  end if;
  with ordered as (
    select storage_path, row_number() over (order by display_order, created_at)::smallint as new_order
    from public.user_photos where user_id = v_user and moderation_status in ('pending', 'approved')
  ) update public.user_photos p set display_order = ordered.new_order from ordered where p.storage_path = ordered.storage_path;
end;
$$;

create function public.set_primary_photo(p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  perform 1 from public.profiles where id = v_user for update;
  perform 1 from public.user_photos where storage_path = p_storage_path and user_id = v_user and moderation_status = 'approved' for update;
  if not found then raise exception 'Approved photo not found'; end if;
  update public.user_photos set is_primary = false where user_id = v_user and is_primary;
  update public.user_photos set is_primary = true where storage_path = p_storage_path and user_id = v_user;
end;
$$;

create function public.get_my_profile()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_result jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select jsonb_build_object(
    'public_user_id', p.public_user_id, 'first_name', p.first_name,
    'date_of_birth', p.date_of_birth, 'gender', p.gender,
    'gender_preferences', p.gender_preferences, 'profession', p.profession,
    'education', p.education, 'relationship_goal', p.relationship_goal,
    'bio', p.bio, 'interests', p.interests, 'account_status', p.account_status,
    'is_paused', p.is_paused,
    'photo_paths', coalesce((select jsonb_agg(ph.storage_path order by ph.display_order)
      from public.user_photos ph where ph.user_id=p.id and ph.moderation_status in ('pending','approved')), '[]'::jsonb)
  ) into v_result from public.profiles p where p.id=v_user;
  return v_result;
end;
$$;

create function public.get_discovery_profiles(p_page integer default 0, p_min_age integer default 18,
  p_max_age integer default 99, p_professions text[] default '{}', p_education text[] default '{}',
  p_goals text[] default '{}', p_interests text[] default '{}')
returns table(public_user_id text, name_initial text, age integer, photo_paths text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_page integer := greatest(0, least(coalesce(p_page, 0), 1000));
begin
  if v_user is null or not private.member_is_eligible(v_user) then raise exception 'Eligible account required'; end if;
  if p_min_age < 18 or p_max_age > 99 or p_min_age > p_max_age then raise exception 'Invalid age filter'; end if;
  return query
  select candidate.public_user_id, upper(left(candidate.first_name, 1)),
    date_part('year', age(current_date, candidate.date_of_birth))::integer,
    coalesce((select array_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id = candidate.id and ph.moderation_status = 'approved'), '{}'::text[])
  from public.profiles candidate
  where candidate.id <> v_user and private.users_are_compatible(v_user, candidate.id)
    and not exists (select 1 from public.passes p where p.sender_id = v_user and p.receiver_id = candidate.id)
    and not exists (select 1 from public.likes l where l.sender_id = v_user and l.receiver_id = candidate.id)
    and not exists (select 1 from public.matches m where m.status = 'active'
      and ((m.user_one_id = v_user and m.user_two_id = candidate.id) or (m.user_two_id = v_user and m.user_one_id = candidate.id)))
    and date_part('year', age(current_date, candidate.date_of_birth)) between p_min_age and p_max_age
    and (cardinality(coalesce(p_professions, '{}')) = 0 or candidate.profession = any(p_professions))
    and (cardinality(coalesce(p_education, '{}')) = 0 or candidate.education = any(p_education))
    and (cardinality(coalesce(p_goals, '{}')) = 0 or candidate.relationship_goal = any(p_goals))
    and (cardinality(coalesce(p_interests, '{}')) = 0 or candidate.interests && p_interests)
  order by candidate.created_at desc, candidate.public_user_id
  limit 20 offset v_page * 20;
end;
$$;

create function public.get_profile_details(p_public_user_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_target uuid; v_result jsonb;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  select id into v_target from public.profiles where public_user_id = p_public_user_id;
  if v_target is null or v_target = v_me or private.is_blocked(v_me, v_target) then raise exception 'Profile unavailable'; end if;
  if not exists (select 1 from public.matches m where m.status = 'active'
    and ((m.user_one_id = v_me and m.user_two_id = v_target) or (m.user_two_id = v_me and m.user_one_id = v_target))) then
    raise exception 'An active mutual match is required';
  end if;
  select jsonb_build_object(
    'public_user_id', p.public_user_id, 'first_name', p.first_name,
    'age', date_part('year', age(current_date, p.date_of_birth))::integer,
    'gender', p.gender, 'profession', p.profession, 'education', p.education,
    'relationship_goal', p.relationship_goal, 'bio', p.bio, 'interests', p.interests,
    'photo_paths', coalesce((select jsonb_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id = p.id and ph.moderation_status = 'approved'), '[]'::jsonb)
  ) into v_result from public.profiles p where p.id = v_target and private.member_is_eligible(p.id);
  if v_result is null then raise exception 'Profile unavailable'; end if;
  return v_result;
end;
$$;

create function public.like_profile(p_public_user_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_target uuid; v_one uuid; v_two uuid; v_match uuid;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  select id into v_target from public.profiles where public_user_id = p_public_user_id;
  if v_target is null or v_target = v_me then raise exception 'Profile unavailable'; end if;
  v_one := least(v_me, v_target); v_two := greatest(v_me, v_target);
  perform 1 from public.profiles where id in (v_one, v_two) order by id for update;
  if not private.users_are_compatible(v_me, v_target) then raise exception 'Profile unavailable'; end if;
  if exists (select 1 from public.passes where sender_id = v_me and receiver_id = v_target) then raise exception 'You already passed this profile'; end if;
  insert into public.likes(sender_id, receiver_id) values (v_me, v_target) on conflict do nothing;
  if exists (select 1 from public.likes where sender_id = v_target and receiver_id = v_me) then
    insert into public.matches(user_one_id, user_two_id) values (v_one, v_two)
    on conflict (user_one_id, user_two_id) do update set status = 'active', unmatched_at = null
    returning public_match_id into v_match;
    return jsonb_build_object('matched', true, 'match_id', v_match);
  end if;
  return jsonb_build_object('matched', false);
end;
$$;

create function public.pass_profile(p_public_user_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_target uuid;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  select id into v_target from public.profiles where public_user_id = p_public_user_id;
  if v_target is null or v_target = v_me or not private.users_are_compatible(v_me, v_target) then raise exception 'Profile unavailable'; end if;
  insert into public.passes(sender_id, receiver_id) values (v_me, v_target) on conflict do nothing;
end;
$$;

create function public.list_likes(p_incoming boolean default true)
returns table(public_user_id text, name_initial text, age integer, photo_paths text[], liked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null or not private.member_is_eligible(v_me) then raise exception 'Eligible account required'; end if;
  return query
  select p.public_user_id, upper(left(p.first_name, 1)), date_part('year', age(current_date, p.date_of_birth))::integer,
    coalesce((select array_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id=p.id and ph.moderation_status='approved'), '{}'::text[]), l.created_at
  from public.likes l join public.profiles p on p.id = case when p_incoming then l.sender_id else l.receiver_id end
  where case when p_incoming then l.receiver_id = v_me else l.sender_id = v_me end
    and private.users_are_compatible(v_me, p.id)
    and not exists (select 1 from public.matches m where m.status='active'
      and ((m.user_one_id=v_me and m.user_two_id=p.id) or (m.user_two_id=v_me and m.user_one_id=p.id)))
  order by l.created_at desc limit 100;
end;
$$;

create function public.list_matches()
returns table(match_id uuid, public_user_id text, first_name text, age integer,
  profession text, education text, relationship_goal text, bio text, interests text[], photo_paths text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  return query
  select m.public_match_id, p.public_user_id, p.first_name,
    date_part('year', age(current_date, p.date_of_birth))::integer,
    p.profession, p.education, p.relationship_goal, p.bio, p.interests,
    coalesce((select array_agg(ph.storage_path order by ph.display_order) from public.user_photos ph
      where ph.user_id=p.id and ph.moderation_status='approved'), '{}'::text[])
  from public.matches m join public.profiles p on p.id = case when m.user_one_id = v_me then m.user_two_id else m.user_one_id end
  where m.status='active' and (m.user_one_id=v_me or m.user_two_id=v_me)
    and private.member_is_eligible(v_me) and private.member_is_eligible(p.id) and not private.is_blocked(v_me,p.id)
  order by m.created_at desc;
end;
$$;

create function public.unmatch_user(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_one uuid; v_two uuid;
begin
  update public.matches set status='unmatched', unmatched_at=now()
  where public_match_id=p_match_id and status='active' and (user_one_id=auth.uid() or user_two_id=auth.uid());
  if not found then raise exception 'Active match not found'; end if;
  select user_one_id, user_two_id into v_one, v_two from public.matches where public_match_id=p_match_id;
  delete from public.likes where (sender_id=v_one and receiver_id=v_two) or (sender_id=v_two and receiver_id=v_one);
end;
$$;

create function public.block_user(p_public_user_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_target uuid;
begin
  select id into v_target from public.profiles where public_user_id=p_public_user_id;
  if v_target is null or v_target=auth.uid() then raise exception 'Profile unavailable'; end if;
  insert into public.blocks(blocker_id, blocked_id) values (auth.uid(),v_target) on conflict do nothing;
  update public.matches set status='blocked', unmatched_at=now()
    where status='active' and least(user_one_id,user_two_id)=least(auth.uid(),v_target)
      and greatest(user_one_id,user_two_id)=greatest(auth.uid(),v_target);
end;
$$;

create function public.send_message(p_match_id uuid, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_public_id text; v_message_id uuid;
begin
  if char_length(btrim(p_message)) not between 1 and 2000 then raise exception 'Message must be between 1 and 2000 characters'; end if;
  select p.public_user_id into v_public_id from public.profiles p
    where p.id=auth.uid() and private.member_is_eligible(p.id);
  if v_public_id is null then raise exception 'Eligible account required'; end if;
  if not exists (select 1 from public.matches m where m.public_match_id=p_match_id and m.status='active'
    and (m.user_one_id=auth.uid() or m.user_two_id=auth.uid()) and not private.is_blocked(m.user_one_id,m.user_two_id)) then
    raise exception 'Active match required to message';
  end if;
  insert into public.messages(public_match_id,sender_public_user_id,message_text)
    values(p_match_id,v_public_id,btrim(p_message)) returning id into v_message_id;
  return v_message_id;
end;
$$;

create function public.mark_match_read(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_public_id text;
begin
  select public_user_id into v_public_id from public.profiles where id=auth.uid();
  if not exists (select 1 from public.matches where public_match_id=p_match_id and status='active'
    and (user_one_id=auth.uid() or user_two_id=auth.uid()) and not private.is_blocked(user_one_id,user_two_id)) then raise exception 'Active match required'; end if;
  update public.messages set read_at=now() where public_match_id=p_match_id
    and sender_public_user_id<>v_public_id and read_at is null;
end;
$$;

create function public.report_user(p_public_user_id text, p_report_type text, p_reason text,
  p_description text default null, p_photo_path text default null, p_message_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_reported uuid; v_report_id uuid;
begin
  select id into v_reported from public.profiles where public_user_id=p_public_user_id;
  if v_reported is null or v_reported=auth.uid() then raise exception 'Invalid report target'; end if;
  if p_report_type not in ('profile','photo','message','harassment','impersonation','fake_account','inappropriate_behaviour','other') then raise exception 'Invalid report type'; end if;
  if p_reason not in ('harassment','fake_profile','underage','inappropriate_content','spam','impersonation','safety_concern','other') then raise exception 'Invalid report reason'; end if;
  if p_report_type='photo' and not exists(select 1 from public.user_photos where user_id=v_reported and storage_path=p_photo_path) then raise exception 'Photo report target not found'; end if;
  if p_report_type='message' and not exists(select 1 from public.messages msg join public.matches m on m.public_match_id=msg.public_match_id
    where msg.id=p_message_id and (m.user_one_id=auth.uid() or m.user_two_id=auth.uid())
      and (m.user_one_id=v_reported or m.user_two_id=v_reported)) then raise exception 'Message report target not found'; end if;
  insert into public.reports(reporter_id,reported_user_id,report_type,reason,description,photo_path,message_id)
  values(auth.uid(),v_reported,p_report_type,p_reason,nullif(btrim(p_description),''),p_photo_path,p_message_id)
  returning id into v_report_id;
  return v_report_id;
end;
$$;

create function public.set_profile_paused(p_paused boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set is_paused=p_paused where id=auth.uid() and account_status='active';
  if not found then raise exception 'Active profile not found'; end if;
end;
$$;

-- Never expose social tables through direct REST writes. Functions are the API.
grant execute on function public.complete_profile(jsonb,boolean,boolean,boolean,boolean),
  public.reserve_photo_slot(), public.finalize_photo_upload(text), public.remove_photo(text),
  public.set_primary_photo(text), public.reorder_photos(text[]), public.get_my_profile(),
  public.get_discovery_profiles(integer,integer,integer,text[],text[],text[],text[]),
  public.get_profile_details(text), public.like_profile(text), public.pass_profile(text),
  public.list_likes(boolean), public.list_matches(), public.unmatch_user(uuid), public.block_user(text),
  public.send_message(uuid,text), public.mark_match_read(uuid),
  public.report_user(text,text,text,text,text,uuid), public.set_profile_paused(boolean)
  to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.complete_profile(jsonb,boolean,boolean,boolean,boolean),
  public.reserve_photo_slot(), public.finalize_photo_upload(text), public.remove_photo(text),
  public.set_primary_photo(text), public.reorder_photos(text[]), public.get_my_profile(),
  public.get_discovery_profiles(integer,integer,integer,text[],text[],text[],text[]),
  public.get_profile_details(text), public.like_profile(text), public.pass_profile(text),
  public.list_likes(boolean), public.list_matches(), public.unmatch_user(uuid), public.block_user(text),
  public.send_message(uuid,text), public.mark_match_read(uuid),
  public.report_user(text,text,text,text,text,uuid), public.set_profile_paused(boolean)
  to authenticated;

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
