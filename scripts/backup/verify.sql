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
