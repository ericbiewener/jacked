-- Felt and Jacked share Supabase Auth. Mood entries are scoped to their owner.
create table public.mood_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  mood smallint not null check (mood between 1 and 9),
  notes text not null default '',
  primary key (user_id, entry_date)
);

alter table public.mood_entries enable row level security;
revoke all on public.mood_entries from public, anon, authenticated;
grant select, insert, update, delete on public.mood_entries to authenticated;
create policy own_entries on public.mood_entries to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Compare each edited day with the version the editor opened. A Markdown
-- edit spanning several dates commits in one transaction or rolls back.
create function public.save_mood_entries(expected_owner uuid, changes jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  change jsonb;
  day_key date;
  stored jsonb;
  desired jsonb;
begin
  if owner_id is null or owner_id is distinct from expected_owner then raise exception 'Sign in to save your journal'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  for change in select value from jsonb_array_elements(changes) loop
    day_key := (change->>'date')::date;
    desired := nullif(change->'after', 'null'::jsonb);
    select jsonb_build_object('mood', mood, 'notes', notes) into stored
      from public.mood_entries where user_id = owner_id and entry_date = day_key;
    if stored is not distinct from desired then continue; end if;
    if stored is distinct from nullif(change->'before', 'null'::jsonb) then
      raise exception 'The entry for % changed on another device. Reopen the editor to see the latest entry.', day_key
        using errcode = '40001';
    end if;
    if desired is null then
      delete from public.mood_entries where user_id = owner_id and entry_date = day_key;
    else
      insert into public.mood_entries (user_id, entry_date, mood, notes)
      values (owner_id, day_key, (desired->>'mood')::smallint, desired->>'notes')
      on conflict (user_id, entry_date) do update set mood = excluded.mood, notes = excluded.notes;
    end if;
  end loop;
end;
$$;

revoke all on function public.save_mood_entries(uuid, jsonb) from public, anon;
grant execute on function public.save_mood_entries(uuid, jsonb) to authenticated;

-- A shared Auth user may have originally registered with email, then linked Google.
-- The OAuth method distinguishes Google sign-in from a password or an email link.
create policy google_sign_in on public.mood_entries as restrictive to authenticated using (
  not ((select auth.jwt()) @> '{"is_anonymous":true}'::jsonb)
  and coalesce((select auth.jwt()) #> '{app_metadata,providers}',
               jsonb_build_array((select auth.jwt()) #>> '{app_metadata,provider}')) ? 'google'
  and coalesce((select auth.jwt()) #> '{app_metadata,providers}',
               jsonb_build_array((select auth.jwt()) #>> '{app_metadata,provider}')) <@ '["email","phone","google"]'::jsonb
  and ((select auth.jwt()) -> 'amr' @> '[{"method":"oauth"}]'::jsonb
       or (select auth.jwt()) -> 'amr' ? 'oauth')
);
