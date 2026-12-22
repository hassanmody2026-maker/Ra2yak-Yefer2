WITH target_tables AS (
  SELECT unnest(ARRAY[
    'profiles',
    'companies',
    'surveys',
    'survey_questions',
    'survey_responses',
    'wallet_transactions',
    'withdrawal_requests',
    'referrals',
    'company_payments',
    'survey_budgets',
    'platform_earnings'
  ]) AS table_name
)
SELECT
  t.table_name,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  (
    SELECT jsonb_agg(jsonb_build_object(
      'column', a.column_name,
      'type', a.data_type,
      'nullable', a.is_nullable,
      'default', a.column_default
    ) ORDER BY a.ordinal_position)
    FROM information_schema.columns a
    WHERE a.table_schema = 'public'
      AND a.table_name = t.table_name
  ) AS columns,
  (
    SELECT jsonb_agg(jsonb_build_object(
      'name', con.conname,
      'type', con.contype,
      'definition', pg_get_constraintdef(con.oid)
    ))
    FROM pg_constraint con
    WHERE con.conrelid = c.oid
  ) AS constraints,
  (
    SELECT jsonb_agg(jsonb_build_object(
      'name', p.policyname,
      'command', p.cmd,
      'roles', p.roles,
      'using', p.qual,
      'check', p.with_check
    ))
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = t.table_name
  ) AS policies
FROM target_tables t
LEFT JOIN pg_class c
  ON c.relname = t.table_name
 AND c.relnamespace = 'public'::regnamespace
ORDER BY t.table_name;
