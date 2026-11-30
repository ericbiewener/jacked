-- Older clients omit these fields when writing a row. NULL keeps normal timer behavior.
alter table public.routine_entries add column ignore_rest_timer boolean;
alter table public.occurrences add column ignore_rest_timer boolean;
