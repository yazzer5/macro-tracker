drop policy if exists "public read meal photos" on storage.objects;
drop policy if exists "public upload meal photos" on storage.objects;
drop policy if exists "public delete meal photos" on storage.objects;

create policy "users upload own meal photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users read own meal photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users delete own meal photos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'meal-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
