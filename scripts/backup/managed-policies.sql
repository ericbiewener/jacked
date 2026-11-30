SELECT format('DROP POLICY IF EXISTS %I ON %I.%I; CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',
  policyname, schemaname, tablename, policyname, schemaname, tablename, permissive, cmd,
  (SELECT string_agg(quote_ident(r), ', ') FROM unnest(roles) r),
  CASE WHEN qual IS NULL THEN '' ELSE ' USING (' || qual || ')' END,
  CASE WHEN with_check IS NULL THEN '' ELSE ' WITH CHECK (' || with_check || ')' END) AS statement
FROM pg_policies WHERE schemaname IN ('auth', 'storage')
ORDER BY schemaname, tablename, policyname;
