alter table public.meals
  add column user_id uuid not null references auth.users(id) on delete cascade;

create index meals_user_id_created_at_idx on public.meals (user_id, created_at desc);

drop policy if exists "public read meals" on public.meals;
drop policy if exists "public insert meals" on public.meals;

create policy "users read own meals" on public.meals
  for select using (auth.uid() = user_id);

create policy "users insert own meals" on public.meals
  for insert with check (auth.uid() = user_id);
