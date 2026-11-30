-- Fuel and Jacked share Auth users. Only Google-authenticated sessions may use the food diary.
create schema fuel;
revoke all on schema fuel from public, anon;
grant usage on schema fuel to authenticated, service_role;

create function fuel.is_google_session() returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce(
    (auth.jwt()->'app_metadata'->'providers' ? 'google' or
     auth.jwt()->'app_metadata'->>'provider' = 'google') and
    (auth.jwt()->'amr' @> '[{"method":"oauth"}]'::jsonb or
     auth.jwt()->'amr' ? 'oauth') and
    not coalesce((auth.jwt()->>'is_anonymous')::boolean, false),
    false
  );
$$;
revoke all on function fuel.is_google_session() from public, anon;
grant execute on function fuel.is_google_session() to authenticated;

create table fuel.diary_records (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 128),
  payload jsonb,
  revision bigint not null default 1,
  mutation_id uuid not null,
  primary key (owner_id, id),
  check (payload is null or (jsonb_typeof(payload) = 'object' and payload ?& array['id', 'kind']
    and payload->>'id' = id and payload->>'kind' in ('entry','water','goals','recipe','food')))
);
alter table fuel.diary_records enable row level security;
revoke all on fuel.diary_records from public, anon, authenticated;
grant select on fuel.diary_records to authenticated;
create policy read_own on fuel.diary_records for select to authenticated using (owner_id = (select auth.uid()) and (select fuel.is_google_session()));

-- Null payloads propagate deletion to offline devices. Mutation IDs acknowledge a retried write.
create function fuel.save_diary_record(p_owner uuid, p_id text, p_payload jsonb, p_revision bigint, p_mutation uuid)
returns fuel.diary_records language plpgsql security definer set search_path = '' as $$
declare
  result fuel.diary_records;
begin
  if p_owner is null or p_owner is distinct from auth.uid() or not fuel.is_google_session() then
    raise exception 'Account changed' using errcode = '42501';
  end if;
  insert into fuel.diary_records (owner_id,id,payload,mutation_id)
    select p_owner,p_id,p_payload,p_mutation where p_revision = 0
    on conflict do nothing returning * into result;
  if found then return result; end if;
  update fuel.diary_records set payload = p_payload, mutation_id = p_mutation, revision = revision + 1
    where owner_id = p_owner and id = p_id and revision = p_revision and mutation_id <> p_mutation
    returning * into result;
  if found then return result; end if;
  select * into strict result from fuel.diary_records where owner_id = p_owner and id = p_id;
  return result;
end $$;
revoke all on function fuel.save_diary_record(uuid,text,jsonb,bigint,uuid) from public, anon;
grant execute on function fuel.save_diary_record(uuid,text,jsonb,bigint,uuid) to authenticated;
