-- Meals can now be typed in without a photo, corrected and deleted.
alter table public.meals
  alter column image_url drop not null,
  add column user_note text,
  add column ai_items jsonb,
  add column edited boolean not null default false;

create policy "users delete own meals" on public.meals
  for delete using (auth.uid() = user_id);

-- Daily targets, one row per user.
create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  targets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "users read own settings" on public.user_settings
  for select using (auth.uid() = user_id);

create policy "users insert own settings" on public.user_settings
  for insert with check (auth.uid() = user_id);

create policy "users update own settings" on public.user_settings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.meals to authenticated;
grant select, insert, update on public.user_settings to authenticated;
