-- NULL is untagged, zero is daily, and bits 0 through 6 select Sunday through Saturday.
alter table public.exercises
  add column pt_weekdays smallint check (pt_weekdays between 0 and 127);

-- Standalone PT sets share the journal's occurrence and set history. Only their
-- daily grouping has a PT date. Regular workouts can include any PT exercise.
alter table public.workouts
  add column pt_date date check (pt_date is null or routine_id is null);
