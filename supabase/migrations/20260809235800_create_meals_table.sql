create table public.meals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  image_url text not null,
  items jsonb not null default '[]'::jsonb,
  total_calories numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  fiber_g numeric,
  confidence text,
  notes text
);

create index meals_created_at_idx on public.meals (created_at desc);

alter table public.meals enable row level security;

-- Single-user app for now: allow the anon/public key full access.
-- Tighten this with real auth before adding multi-user support.
create policy "public read meals" on public.meals
  for select using (true);

create policy "public insert meals" on public.meals
  for insert with check (true);
