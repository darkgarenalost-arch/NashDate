-- Preserve existing public IDs while making future random IDs 80-bit values.
alter table public.profiles alter column public_user_id set default
  ('NSK-' || upper(encode(extensions.gen_random_bytes(10), 'hex')));
