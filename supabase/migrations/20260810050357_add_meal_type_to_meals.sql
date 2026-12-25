alter table public.meals
  add column meal_type text not null default 'snack'
  check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack'));

alter table public.meals alter column meal_type drop default;
