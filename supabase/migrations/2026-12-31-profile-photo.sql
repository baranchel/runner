-- RA-71: profile photo. Run once in the SQL Editor, BEFORE the eas update.
alter table public.profiles add column photo text
  constraint profiles_photo_own check (photo ~ ('^' || user_id::text || '/[a-z0-9-]+\.jpg$'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;
-- Reading by address needs no rule (public bucket). Adding, listing and deleting: own folder only.
create policy "avatars own add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name ~ ('^' || auth.uid()::text || '/[a-z0-9-]+\.jpg$'));
create policy "avatars own list" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function private.person(who uuid, short boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'username', p.username, 'photo', p.photo,
    'name', concat_ws(' ', p.first_name, case when short then left(p.last_name, 1) else p.last_name end))
  from public.profiles p where p.user_id = who
$$;
