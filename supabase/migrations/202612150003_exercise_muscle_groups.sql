-- NULL is untagged. The six flags are Chest (1), Back (2), Arms (4),
-- Legs (8), Core (16), and Shoulders (32).
alter table public.exercises
  add column muscle_groups smallint check (muscle_groups between 1 and 63);
