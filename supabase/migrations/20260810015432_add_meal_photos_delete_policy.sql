create policy "public delete meal photos" on storage.objects
  for delete using (bucket_id = 'meal-photos');
