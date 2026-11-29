create type public.measurement as enum ('reps', 'timed');
create type public.weight_unit as enum ('lb', 'kg');

create table public.exercises (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''), tracking public.measurement not null,
  notes text not null default '', demo_url text not null default '' check (demo_url = '' or demo_url ~* '^https?://'),
  image_path text not null default '' check (image_path = '' or split_part(image_path, '/', 1) = user_id::text),
  rest_seconds integer check (rest_seconds >= 0), archived boolean not null default false,
  quick_added_at bigint, unique(user_id,id)
);
create table public.routines (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''), unique(user_id,id)
);
create table public.routine_entries (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  routine_id uuid not null, exercise_id uuid not null, rank double precision not null,
  default_sets integer check (default_sets > 0),
  foreign key(user_id,routine_id) references public.routines(user_id,id) on delete cascade,
  foreign key(user_id,exercise_id) references public.exercises(user_id,id)
);
create table public.workouts (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  name text not null, started_at bigint not null, routine_id uuid, unique(user_id,id),
  foreign key(user_id,routine_id) references public.routines(user_id,id) on delete set null (routine_id)
);
create table public.intervals (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  workout_id uuid not null, started_at bigint not null, ended_at bigint check(ended_at >= started_at),
  foreign key(user_id,workout_id) references public.workouts(user_id,id)
);
create table public.occurrences (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  workout_id uuid not null, exercise_id uuid not null, rank double precision not null,
  default_sets integer check(default_sets > 0), unique(user_id,id),
  foreign key(user_id,workout_id) references public.workouts(user_id,id),
  foreign key(user_id,exercise_id) references public.exercises(user_id,id)
);
create table public.completed_sets (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade,
  occurrence_id uuid not null, set_number integer not null check(set_number > 0),
  weight_kg numeric not null check(weight_kg >= 0 and weight_kg < 'Infinity'::numeric),
  tracking public.measurement not null, amount integer not null check(amount > 0),
  completed_at bigint not null, unique(occurrence_id,set_number),
  foreign key(user_id,occurrence_id) references public.occurrences(user_id,id)
);
create table public.settings (
  id uuid primary key, user_id uuid not null references auth.users on delete cascade check(id = user_id),
  unit public.weight_unit not null, rest_seconds integer not null check(rest_seconds >= 0),
  keep_awake boolean not null
);
create table public.journal_versions (
  user_id uuid primary key references auth.users on delete cascade, revision bigint not null default 0
);

create index occurrences_by_workout on public.occurrences(user_id,workout_id,rank,id);
create index occurrences_by_exercise on public.occurrences(user_id,exercise_id,workout_id);
create index workouts_by_start on public.workouts(user_id,started_at desc);
create index intervals_by_workout on public.intervals(user_id,workout_id);
create index routine_entries_by_routine on public.routine_entries(user_id,routine_id,rank,id);
create index completed_sets_by_performance on public.completed_sets(user_id,occurrence_id,tracking,completed_at desc);

do $$
declare t text;
begin
  foreach t in array array['exercises','routines','routine_entries','workouts','intervals','occurrences','completed_sets','settings','journal_versions'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy owner_read on public.%I for select to authenticated using (user_id = (select auth.uid()))',t);
  end loop;
end $$;

-- Intervals are the authoritative clock. The union prevents concurrent devices from double counting.
create view public.workout_times with (security_invoker = true) as
with totals as (
  select workout_id, bool_or(ended_at is null) as running, max(ended_at) as last_close,
    range_agg(int8range(started_at,ended_at,'[)')) filter (where ended_at is not null) as closed
  from public.intervals group by workout_id
)
select workout_id, case when not running then last_close end as ended_at,
  coalesce((select sum(upper(r)-lower(r)) from unnest(closed) r),0)::bigint / 1000 as duration_seconds
from totals;
grant select on public.workout_times to authenticated;

-- A single MVCC snapshot supplies a consistent merge base, including empty journals.
create function public.read_journal() returns jsonb language sql stable security invoker set search_path = '' as $$
select jsonb_build_object('owner',auth.uid(),'revision', coalesce((select revision from public.journal_versions where user_id = auth.uid()),0),
  'data',jsonb_build_object(
    'exercises',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.exercises t where user_id=auth.uid()),
    'routines',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routines t where user_id=auth.uid()),
    'routine_entries',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.routine_entries t where user_id=auth.uid()),
    'workouts',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.workouts t where user_id=auth.uid()),
    'intervals',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.intervals t where user_id=auth.uid()),
    'occurrences',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.occurrences t where user_id=auth.uid()),
    'completed_sets',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.completed_sets t where user_id=auth.uid()),
    'settings',(select coalesce(jsonb_object_agg(id,to_jsonb(t)-'user_id'),'{}') from public.settings t where user_id=auth.uid())
  ));
$$;

-- Only this RPC can write. All identifiers come from the allowlist and the owner always comes from JWT.
-- A stale revision asks the caller to merge and retry. All accepted changes commit together.
create function public.write_journal(expected_owner uuid, expected_revision bigint, changes jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid(); current_revision bigint; t text; item jsonb; assignments text; changed int;
  table_order text[] := array['exercises','routines','workouts','routine_entries','occurrences','intervals','completed_sets','settings'];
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
      from information_schema.columns where table_schema='public' and table_name=t and column_name not in ('id','user_id');
    for item in select value from jsonb_array_elements(changes->t->'put') loop
      execute format('insert into public.%1$I as existing select * from jsonb_populate_record(null::public.%1$I,$1)
        on conflict(id) do update set %2$s where existing.user_id=$2',t,assignments)
        using item || jsonb_build_object('user_id',owner_id),owner_id;
      get diagnostics changed = row_count;
      if changed <> 1 then raise exception 'Record unavailable'; end if;
    end loop;
  end loop;
  update public.journal_versions set revision=revision+1 where user_id=owner_id returning revision into current_revision;
  return current_revision;
end $$;
revoke all on function public.write_journal(uuid,bigint,jsonb), public.read_journal() from public,anon;
grant execute on function public.write_journal(uuid,bigint,jsonb), public.read_journal() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('exercise-images','exercise-images',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy exercise_image_read on storage.objects for select to authenticated using
  (bucket_id='exercise-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy exercise_image_create on storage.objects for insert to authenticated with check
  (bucket_id='exercise-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy exercise_image_delete on storage.objects for delete to authenticated using
  (bucket_id='exercise-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
