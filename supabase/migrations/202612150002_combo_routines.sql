-- A combo keeps its identity even if a source routine is later deleted.
alter table public.routines add column is_combo boolean not null default false;

create table public.routine_parts (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  combo_id uuid not null,
  routine_id uuid not null,
  rank double precision not null,
  check (combo_id <> routine_id),
  foreign key (user_id, combo_id) references public.routines(user_id, id) on delete cascade,
  foreign key (user_id, routine_id) references public.routines(user_id, id) on delete cascade
);
create index routine_parts_by_combo on public.routine_parts(user_id, combo_id, rank, id);
create index routine_parts_by_source on public.routine_parts(user_id, routine_id);

alter table public.routine_parts enable row level security;
revoke all on public.routine_parts from public, anon, authenticated;
grant select on public.routine_parts to authenticated;
create policy owner_read on public.routine_parts for select to authenticated
  using (user_id = (select auth.uid()));

-- A single MVCC snapshot supplies a consistent merge base, including empty journals.
create or replace function public.read_journal() returns jsonb language sql stable security invoker set search_path = '' as $$
select jsonb_build_object('owner',auth.uid(),'revision', coalesce((select revision from public.journal_versions where user_id = auth.uid()),0),
  'data',jsonb_build_object(
    'exercises',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.exercises t where user_id=auth.uid()),
    'routines',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routines t where user_id=auth.uid()),
    'routine_entries',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routine_entries t where user_id=auth.uid()),
    'routine_parts',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routine_parts t where user_id=auth.uid()),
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
  table_order text[] := array['exercises','routines','routine_parts','schedule_days','workouts','routine_entries','occurrences','intervals','completed_sets','settings'];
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
  update public.journal_versions set revision=revision+1 where user_id=owner_id returning revision into current_revision;
  return current_revision;
end $$;
