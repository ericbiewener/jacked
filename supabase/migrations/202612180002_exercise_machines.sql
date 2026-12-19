-- Keep the identity of a machine when its label changes or it leaves the picker.
create table public.exercise_machines (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  exercise_id uuid not null,
  name text not null check (btrim(name) <> ''),
  rank double precision not null,
  archived boolean not null default false,
  unique (user_id, id),
  foreign key (user_id, exercise_id) references public.exercises(user_id, id) on delete cascade
);
create index exercise_machines_by_exercise on public.exercise_machines(user_id, exercise_id, rank, id);

alter table public.exercise_machines enable row level security;
revoke all on public.exercise_machines from public, anon, authenticated;
grant select on public.exercise_machines to authenticated;
create policy owner_read on public.exercise_machines for select to authenticated
  using (user_id = (select auth.uid()));

-- Existing performances have no known machine. Never infer one from new options.
alter table public.completed_sets
  add column machine_id uuid,
  add foreign key (user_id, machine_id) references public.exercise_machines(user_id, id);
create index completed_sets_by_machine on public.completed_sets(user_id, machine_id)
  where machine_id is not null;

-- A single MVCC snapshot supplies a consistent merge base, including empty journals.
create or replace function public.read_journal() returns jsonb language sql stable security invoker set search_path = '' as $$
select jsonb_build_object('owner',auth.uid(),'revision', coalesce((select revision from public.journal_versions where user_id = auth.uid()),0),
  'data',jsonb_build_object(
    'exercises',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.exercises t where user_id=auth.uid()),
    'exercise_machines',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.exercise_machines t where user_id=auth.uid()),
    'routines',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routines t where user_id=auth.uid()),
    'routine_entries',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routine_entries t where user_id=auth.uid()),
    'routine_parts',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routine_parts t where user_id=auth.uid()),
    'combo_supersets',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.combo_supersets t where user_id=auth.uid()),
    'schedule_days',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.schedule_days t where user_id=auth.uid()),
    'workouts',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.workouts t where user_id=auth.uid()),
    'intervals',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.intervals t where user_id=auth.uid()),
    'occurrences',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.occurrences t where user_id=auth.uid()),
    'completed_sets',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.completed_sets t where user_id=auth.uid()),
    'settings',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.settings t where user_id=auth.uid())
  ));
$$;

-- Only this RPC can write. All identifiers come from the allowlist and the owner always comes from JWT.
-- A stale revision asks the caller to merge and retry. All accepted changes commit together.
create or replace function public.write_journal(expected_owner uuid, expected_revision bigint, changes jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid(); current_revision bigint; t text; item jsonb; assignments text; changed int;
  table_order text[] := array['exercises','exercise_machines','routines','routine_parts','schedule_days','workouts','routine_entries','combo_supersets','occurrences','intervals','completed_sets','settings'];
begin
  if owner_id is null or owner_id is distinct from expected_owner then raise exception 'Sign in with the journal owner account'; end if;
  insert into public.journal_versions(user_id) values(owner_id) on conflict do nothing;
  select revision into current_revision from public.journal_versions where user_id=owner_id for update;
  if current_revision <> expected_revision then return -1; end if;
  for i in reverse array_length(table_order,1)..1 loop
    t := table_order[i];
    for item in select value from jsonb_array_elements(changes->t->'remove') loop
      execute format('delete from public.%I where id=$1 and user_id=$2',t) using (item#>>'{}')::uuid,owner_id;
    end loop;
  end loop;
  foreach t in array table_order loop
    select string_agg(format('%1$I=excluded.%1$I',column_name),',') into assignments
      from information_schema.columns where table_schema='public' and table_name=t and column_name not in ('id','user_id')
        and not (t = 'routines' and column_name = 'is_combo');
    for item in select value from jsonb_array_elements(changes->t->'put') loop
      -- The type is fixed at creation. Older clients omit it on inserts and renames.
      if t = 'routines' then item := '{"is_combo":false}'::jsonb || item; end if;
      execute format('insert into public.%1$I as existing select * from jsonb_populate_record(null::public.%1$I,$1)
        on conflict(id) do update set %2$s where existing.user_id=$2',t,assignments)
        using item || jsonb_build_object('user_id',owner_id),owner_id;
      get diagnostics changed = row_count;
      if changed <> 1 then raise exception 'Record unavailable'; end if;
    end loop;
  end loop;
  -- Only ordinary routines own exercises and only combos own references.
  if changes ? 'routine_parts' and exists (
    select from public.routine_parts p
    join public.routines parent on parent.id = p.combo_id
    join public.routines source on source.id = p.routine_id
    where p.user_id = owner_id and (not parent.is_combo or source.is_combo)
  ) then raise exception 'A combo can only link to regular routines'; end if;
  if changes ? 'routine_entries' and exists (
    select from public.routine_entries e join public.routines r on r.id = e.routine_id
    where e.user_id = owner_id and r.is_combo
  ) then raise exception 'A combo cannot contain exercise entries'; end if;
  -- Partner IDs are ordered and may repeat. Check the entire resulting journal
  -- on relationship changes, including a physical deletion of an exercise.
  if (changes ?| array['combo_supersets','routine_parts','routine_entries']
      or jsonb_array_length(changes->'exercises'->'remove') > 0) and exists (
    select from public.combo_supersets s
    join public.routine_parts p on p.id = s.part_id
    join public.routine_entries e on e.id = s.entry_id
    where s.user_id = owner_id and (
      p.routine_id <> e.routine_id or exists (
        select from unnest(s.partner_ids) partner(id)
        where not exists (
          select from public.exercises x where x.user_id = owner_id and x.id = partner.id
        )
      )
    )
  ) then raise exception 'Invalid combo superset'; end if;
  -- The foreign keys check ownership. A machine must also belong to the
  -- exercise for this set, including when a parent record changes.
  if changes ?| array['exercise_machines','occurrences','completed_sets'] and exists (
    select from public.completed_sets s
    join public.occurrences o on o.id = s.occurrence_id
    join public.exercise_machines m on m.id = s.machine_id
    where s.user_id = owner_id and m.exercise_id <> o.exercise_id
  ) then raise exception 'Machine belongs to another exercise'; end if;
  update public.journal_versions set revision=revision+1 where user_id=owner_id returning revision into current_revision;
  return current_revision;
end $$;
