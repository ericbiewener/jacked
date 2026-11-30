-- A private import is staged in this project's Vault. Fresh databases have
-- no staged journal, so replaying the migration there does not create any entries.
do $$
declare
  staged_id uuid;
  batch jsonb;
  owner_id uuid;
begin
  select id, decrypted_secret::jsonb into staged_id, batch
    from vault.decrypted_secrets where name = 'felt_journal_import_202611300005';
  if staged_id is null then return; end if;

  owner_id := (batch->>'owner')::uuid;
  if not exists (select from auth.identities where user_id = owner_id and provider = 'google') then
    raise exception 'The staged journal has no matching Google account';
  end if;
  if jsonb_typeof(batch->'entries') is distinct from 'array' then
    raise exception 'Expected a list of journal entries';
  end if;
  if jsonb_array_length(batch->'entries') = 0 then raise exception 'The staged journal is empty'; end if;

  -- Serialize the import with saves made through the Felt editor.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  insert into public.mood_entries (user_id, entry_date, mood, notes)
    select owner_id, entry_date, mood, notes from jsonb_to_recordset(batch->'entries')
      as source(entry_date date, mood smallint, notes text)
    on conflict (user_id, entry_date) do nothing;

  if exists (
    select from jsonb_to_recordset(batch->'entries') as source(entry_date date, mood smallint, notes text)
      left join public.mood_entries saved on saved.user_id = owner_id and saved.entry_date = source.entry_date
      where saved.entry_date is null or (saved.mood, saved.notes) is distinct from (source.mood, source.notes)
  ) then
    raise exception 'An existing entry differs from the import. No entries were changed';
  end if;

  delete from vault.secrets where id = staged_id;
end $$;
