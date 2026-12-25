insert into storage.buckets (id, name, public)
values ('meal-photos', 'meal-photos', true)
on conflict (id) do nothing;

create policy "public read meal photos" on storage.objects
  for select using (bucket_id = 'meal-photos');

create policy "public upload meal photos" on storage.objects
  for insert with check (bucket_id = 'meal-photos');
