create policy "users update own meals" on public.meals
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
