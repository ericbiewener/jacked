-- Membership is scoped to the containing workout or routine. Standalone timer
-- preferences stay on each exercise when a superset is created or ungrouped.
alter table public.routine_entries
  add column superset_id uuid,
  add column superset_rest boolean;

alter table public.occurrences
  add column superset_id uuid,
  add column superset_rest boolean;
