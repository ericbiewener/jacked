-- These checks run only inside the disposable restore database.
DO $$
DECLARE
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  seen integer;
BEGIN
  IF EXISTS (
    SELECT FROM public.completed_sets s
    LEFT JOIN public.occurrences o ON (o.id, o.user_id) = (s.occurrence_id, s.user_id)
    LEFT JOIN public.workouts w ON (w.id, w.user_id) = (o.workout_id, o.user_id)
    LEFT JOIN auth.users u ON u.id = w.user_id
    WHERE u.id IS NULL
  ) THEN RAISE EXCEPTION 'A restored set has no matching owner and workout'; END IF;

  IF NOT EXISTS (SELECT FROM storage.buckets WHERE id = 'exercise-images' AND NOT public)
    OR EXISTS (
      SELECT FROM public.exercises e WHERE e.image_path <> '' AND NOT EXISTS (
        SELECT FROM storage.objects o WHERE o.bucket_id = 'exercise-images' AND o.name = e.image_path
      )
    ) THEN RAISE EXCEPTION 'Exercise image metadata is incomplete'; END IF;

  INSERT INTO auth.users (id) VALUES (owner_a), (owner_b);
  INSERT INTO public.exercises (id, user_id, name, tracking)
    VALUES (gen_random_uuid(), owner_a, 'Restore verification', 'reps'),
           (gen_random_uuid(), owner_b, 'Restore verification', 'reps');
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO seen FROM public.exercises;
  IF seen <> 1 OR EXISTS (SELECT FROM public.exercises WHERE user_id <> owner_a)
    OR (public.read_journal()->>'owner')::uuid <> owner_a
    THEN RAISE EXCEPTION 'Restored journal ownership check failed'; END IF;
  RESET ROLE;
END $$;

-- Older snapshots predate Felt. Verify its data and policies once its migration exists.
DO $$
DECLARE
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
BEGIN
  IF NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version = '202611300003') THEN RETURN; END IF;
  IF EXISTS (
    SELECT FROM public.mood_entries m LEFT JOIN auth.users u ON u.id = m.user_id
    WHERE u.id IS NULL OR m.mood NOT BETWEEN 1 AND 9
  ) THEN RAISE EXCEPTION 'A restored mood entry has an invalid owner or score'; END IF;

  INSERT INTO auth.users (id) VALUES (owner_a), (owner_b);
  INSERT INTO public.mood_entries (user_id, entry_date, mood)
    VALUES (owner_a, '2026-01-02', 7), (owner_b, '2026-01-02', 5);
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'app_metadata',
    jsonb_build_object('provider', 'google'), 'amr', '[{"method":"oauth"}]'::jsonb)::text, true);
  SET LOCAL ROLE authenticated;
  IF (SELECT count(*) FROM public.mood_entries) <> 1
    OR NOT EXISTS (SELECT FROM public.mood_entries WHERE user_id = owner_a AND mood = 7)
    THEN RAISE EXCEPTION 'Restored mood entry ownership check failed'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'app_metadata',
    jsonb_build_object('provider', 'email'), 'amr', '[{"method":"password"}]'::jsonb)::text, true);
  IF EXISTS (SELECT FROM public.mood_entries)
    THEN RAISE EXCEPTION 'A non-Google session can read restored mood entries'; END IF;
  RESET ROLE;
END $$;

-- Snapshots taken before Fuel joined this project have no nutrition schema.
DO $$
DECLARE
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
BEGIN
  IF to_regclass('fuel.diary_records') IS NULL THEN
    IF EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version = '202611300004')
      THEN RAISE EXCEPTION 'The migrated Fuel schema is missing from the restore'; END IF;
    RETURN;
  END IF;
  IF EXISTS (SELECT FROM fuel.diary_records r LEFT JOIN auth.users u ON u.id = r.owner_id WHERE u.id IS NULL)
    THEN RAISE EXCEPTION 'A restored food diary has no owner'; END IF;
  INSERT INTO auth.users(id) VALUES (owner_a),(owner_b);
  INSERT INTO fuel.diary_records(owner_id,id,mutation_id) VALUES (owner_b,'restore-test',gen_random_uuid());
  PERFORM set_config('request.jwt.claim.sub',owner_a::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_a,'app_metadata',
    jsonb_build_object('provider','google'),'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
  SET LOCAL ROLE authenticated;
  PERFORM fuel.save_diary_record(owner_a,'restore-test',NULL,0,gen_random_uuid());
  IF (SELECT count(*) FROM fuel.diary_records) <> 1 OR EXISTS (SELECT FROM fuel.diary_records WHERE owner_id <> owner_a)
    THEN RAISE EXCEPTION 'Restored food diary ownership check failed'; END IF;
  RESET ROLE;
END $$;
