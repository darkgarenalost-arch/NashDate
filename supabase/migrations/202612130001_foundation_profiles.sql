-- NashDate identity and eligibility foundation.
-- Profile reads are self-only. Future discovery/matched-profile access must use
-- narrowly scoped RPC functions; never grant direct access to private fields.

create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  public_user_id text not null unique
    default ('NSK-' || upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 10))),
  first_name text not null check (char_length(btrim(first_name)) between 1 and 50),
  date_of_birth date not null check (date_of_birth <= (current_date - interval '18 years')::date),
  gender text not null check (char_length(btrim(gender)) between 1 and 40),
  gender_preferences text[] not null default '{}'
    check (cardinality(gender_preferences) <= 4),
  profession text not null check (profession in (
    'Student', 'Business owner', 'Working professional', 'IT / Software',
    'Healthcare', 'Education', 'Government employee', 'Freelancer', 'Other'
  )),
  education text not null check (education in (
    'High school', 'Diploma', 'Undergraduate', 'Postgraduate', 'Other'
  )),
  relationship_goal text not null check (relationship_goal in (
    'Casual', 'Long-term', 'Intimacy, no commitment'
  )),
  bio text not null default '' check (char_length(bio) <= 500),
  interests text[] not null default '{}'
    check (cardinality(interests) <= 10),
  age_confirmed boolean not null default false,
  residency_confirmed boolean not null default false,
  residency_confirmed_at timestamptz,
  terms_version text,
  terms_accepted_at timestamptz,
  privacy_version text,
  privacy_accepted_at timestamptz,
  selfie_verified boolean not null default false,
  account_status text not null default 'incomplete'
    check (account_status in ('incomplete', 'active', 'suspended', 'banned', 'deleted')),
  is_paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((residency_confirmed_at is not null) = residency_confirmed),
  check ((terms_accepted_at is not null) = (terms_version is not null)),
  check ((privacy_accepted_at is not null) = (privacy_version is not null))
);

create index profiles_discovery_status_idx
  on public.profiles (account_status, is_paused, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (
  id, first_name, date_of_birth, gender, gender_preferences, profession, education,
  relationship_goal, bio, interests, age_confirmed, residency_confirmed,
  residency_confirmed_at, terms_version, terms_accepted_at, privacy_version,
  privacy_accepted_at, is_paused
) on public.profiles to authenticated;
grant update (
  first_name, date_of_birth, gender, gender_preferences, profession, education,
  relationship_goal, bio, interests, age_confirmed, residency_confirmed,
  residency_confirmed_at, terms_version, terms_accepted_at, privacy_version,
  privacy_accepted_at, is_paused
) on public.profiles to authenticated;

create policy "members read own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "members create own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id and account_status = 'incomplete' and selfie_verified = false);

create policy "members update own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

comment on table public.profiles is
  'Private profile data. Direct reads are owner-only; discovery and matched views must be separate security-reviewed RPCs.';
comment on column public.profiles.id is 'Internal auth UUID; never expose as a public profile identifier.';
comment on column public.profiles.public_user_id is 'Random public application ID; not derived from Google identity.';
comment on column public.profiles.residency_confirmed is 'User self-declaration only; not independently verified.';
