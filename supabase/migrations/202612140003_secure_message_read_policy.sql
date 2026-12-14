-- Keep match rows private while allowing the messages RLS policy to validate
-- active participants without requiring clients to SELECT public.matches.
create or replace function private.member_can_read_messages(p_public_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.matches m
    where m.public_match_id = p_public_match_id
      and m.status = 'active'
      and (m.user_one_id = auth.uid() or m.user_two_id = auth.uid())
      and private.member_is_active(m.user_one_id)
      and private.member_is_active(m.user_two_id)
      and not private.is_blocked(m.user_one_id, m.user_two_id)
  );
$$;

revoke all on function private.member_can_read_messages(uuid) from public, anon, authenticated;
grant execute on function private.member_can_read_messages(uuid) to authenticated;

drop policy if exists "active matched participants can read messages" on public.messages;
drop policy if exists "matched participants can read messages" on public.messages;

create policy "active matched participants can read messages"
  on public.messages for select to authenticated
  using (private.member_can_read_messages(messages.public_match_id));

comment on function private.member_can_read_messages(uuid)
  is 'RLS helper: returns whether auth.uid() is an active, unblocked participant in the specified match. Does not expose match rows.';
