-- Sync status, data freshness, Ask Claude's query function, the MFA rule on
-- every table, and who may use what. Run after 01 to 05, and again after adding a table.
-- Safe to run again at any time.

BEGIN;


-- ####################################################################
-- Data freshness
-- ####################################################################

-- Data freshness notes: "Synced X ago" and "Newest record added X ago" on
-- every dashboard tab.
--
--   1. sync_status: one row per sync job, written by the sync scripts
--   2. get_data_freshness(): newest change per data source


-- ============================================================
-- 1. sync_status
-- ============================================================
-- One row per user per sync job. Each sync script upserts its row when a run
-- ends (scripts/lib/sync-status.mjs):
--
--   last_attempt_at  every run that got far enough to write, success or not
--   last_success_at  runs that finished with no errors; a failed run leaves it
--   last_error       the failed run's error, NULL after a good run
--
-- Per-bank health stays on plaid_connections (sql/01_core_tables.sql).
-- This table is per job, so it also records failures that aren't Plaid's,
-- such as a database write failing.
--
-- Signed-in users can read their own rows. There are no write policies: only
-- the sync scripts write, with the service role key, which bypasses RLS.
CREATE TABLE IF NOT EXISTS sync_status (
  sync_type        TEXT        NOT NULL CHECK (sync_type IN (
                                 'transactions',
                                 'investment_transactions',
                                 'investment_balances'
                               )),
  last_attempt_at  TIMESTAMPTZ NOT NULL,
  last_success_at  TIMESTAMPTZ,
  last_error       TEXT,
  user_id          UUID        NOT NULL REFERENCES auth.users(id),
  PRIMARY KEY (user_id, sync_type)
);

ALTER TABLE sync_status ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON sync_status TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON sync_status TO service_role;

DROP POLICY IF EXISTS "Users read own sync status" ON sync_status;
CREATE POLICY "Users read own sync status" ON sync_status
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);


-- ============================================================
-- 2. get_data_freshness()
-- ============================================================
-- Newest insert or real update per data source, in one call. The app maps
-- each tab to its sources (src/lib/data-freshness.ts). A source with no rows
-- comes back with last_added_at NULL.
--
-- Balances are split by account type so a hand-entered checking balance
-- doesn't count as new investment data.
--
-- p_user_id: leave NULL in the app (row-level security scopes it). Pass a
-- user id from contexts that bypass RLS (SQL editor, Supabase MCP).
CREATE OR REPLACE FUNCTION get_data_freshness(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (
  source TEXT,
  last_added_at TIMESTAMPTZ
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT 'transactions', MAX(GREATEST(inserted_at, updated_at))
  FROM fct_transactions
  WHERE p_user_id IS NULL OR user_id = p_user_id

  UNION ALL
  SELECT 'investment_transactions', MAX(GREATEST(inserted_at, updated_at))
  FROM fct_investment_transactions
  WHERE p_user_id IS NULL OR user_id = p_user_id

  UNION ALL
  SELECT
    CASE WHEN LOWER(TRIM(a.account_type)) = 'investment' THEN 'investment_balances' ELSE 'account_balances' END,
    MAX(GREATEST(sb.inserted_at, sb.updated_at))
  FROM dim_starting_balances sb
  JOIN dim_accounts a ON a.account_id = sb.account_id
  WHERE p_user_id IS NULL OR sb.user_id = p_user_id
  GROUP BY 1

  UNION ALL
  SELECT 'holdings', MAX(GREATEST(inserted_at, updated_at))
  FROM fct_investment_holdings_snapshot
  WHERE p_user_id IS NULL OR user_id = p_user_id

  UNION ALL
  SELECT 'loans', MAX(GREATEST(inserted_at, updated_at))
  FROM dim_loans
  WHERE p_user_id IS NULL OR user_id = p_user_id;
$$;


-- ####################################################################
-- Ask Claude read-only query function
-- ####################################################################

-- Runs Ask Claude's SQL (src/app/api/chat/route.ts) as the signed-in user, so
-- row-level security limits it to that user's rows. STABLE makes it read-only:
-- Postgres refuses any write in the query, and the API runs it in a read-only
-- transaction, which also covers functions the query calls.
--
-- It is SECURITY DEFINER and owned by authenticated, the role signed-in users
-- already have. That gives the query no extra access. It is there because
-- Postgres refuses to change role inside a SECURITY DEFINER function. Without
-- it, the query could switch to service_role and skip row-level security.

-- The earlier version ran as its owner and skipped row-level security.
DROP FUNCTION IF EXISTS public.execute_readonly_query(text, uuid);

CREATE OR REPLACE FUNCTION public.execute_readonly_query(query_text TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result JSONB;
BEGIN
  -- With any other owner this would run with that owner's access, so stop
  IF current_user <> 'authenticated' THEN
    RAISE EXCEPTION 'execute_readonly_query must be owned by authenticated: run sql/06_sync_and_server.sql';
  END IF;

  -- Check MFA before running anything. The query could otherwise change the
  -- session settings the require_mfa policies read, and pass as verified.
  IF NOT public.is_mfa_session() THEN
    RAISE EXCEPTION 'Sign in with your MFA code or Face ID first';
  END IF;

  -- Safety: only allow SELECT / WITH
  IF NOT (
    LOWER(TRIM(query_text)) ~ '^(select|with)\s'
  ) THEN
    RAISE EXCEPTION 'Only SELECT queries are allowed';
  END IF;

  -- Block dangerous keywords and the Plaid connections table
  IF LOWER(query_text) ~ '(insert|update|delete|drop|alter|create|truncate|grant|revoke|plaid_connections)' THEN
    RAISE EXCEPTION 'Query contains forbidden keyword';
  END IF;

  -- Block functions that read or change session settings (which hold the user's
  -- sign-in), functions that run SQL from a string, and names written as unicode
  -- escapes. The last two would hide a word from the check above.
  IF LOWER(query_text) ~ '(set_config|current_setting|_to_xml|ts_stat|ts_rewrite|execute_readonly_query|u&["''])' THEN
    RAISE EXCEPTION 'Query contains a function that is not allowed';
  END IF;

  -- Execute and return as JSON
  EXECUTE 'SELECT COALESCE(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM (' || query_text || ') t'
  INTO result;

  RETURN result;
END;
$$;

-- A function's new owner must be allowed to create in the schema, so allow it
-- for this one step
GRANT CREATE ON SCHEMA public TO authenticated;
ALTER FUNCTION public.execute_readonly_query(text) OWNER TO authenticated;
REVOKE CREATE ON SCHEMA public FROM authenticated;

-- Signed-in users only. Supabase grants EXECUTE on new functions to PUBLIC and
-- anon by default, so take it away.
REVOKE EXECUTE ON FUNCTION public.execute_readonly_query(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.execute_readonly_query(text) TO authenticated;


-- ####################################################################
-- Require MFA
-- ####################################################################

-- A password alone must not reach any data, even by calling the database
-- directly instead of using the app. A session counts once the 6-digit code was
-- entered (aal2) or when it was started with a passkey. Supabase only lets a
-- session that entered the code add a passkey, so a stolen password can't add one.
-- The app applies the same rule in src/lib/session-assurance.ts.
CREATE OR REPLACE FUNCTION public.is_mfa_session()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    auth.jwt() ->> 'aal' = 'aal2'
      OR auth.jwt() -> 'amr' @> '[{"method": "passkey"}]'::jsonb,
    FALSE
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_mfa_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_mfa_session() TO authenticated;

-- Adds the rule to every table with row-level security. RESTRICTIVE means it
-- applies on top of each table's own policies instead of widening them. The sync
-- scripts use service_role, which skips row-level security. Run this file again
-- after adding a table.
DO $$
DECLARE
  t REGCLASS;
BEGIN
  FOR t IN
    SELECT oid::regclass FROM pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relkind IN ('r', 'p')
      AND relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS require_mfa ON %s', t);
    EXECUTE format(
      'CREATE POLICY require_mfa ON %s AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.is_mfa_session())) WITH CHECK ((SELECT public.is_mfa_session()))',
      t
    );
  END LOOP;
END $$;


-- ####################################################################
-- Permissions
-- ####################################################################

-- Supabase gives anon (the public key, no sign-in) and authenticated every
-- permission on new tables and functions, and leaves the blocking to row-level
-- security. Take away what the app never uses, so one missing policy can't
-- expose a table. keep_alive is left out: the public key updates it, and
-- sql/01_core_tables.sql sets its permissions.
DO $$
DECLARE
  t REGCLASS;
BEGIN
  FOR t IN
    SELECT oid::regclass FROM pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relkind IN ('r', 'p', 'v')
      AND relname <> 'keep_alive'
  LOOP
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon', t);
    -- Row-level security doesn't cover TRUNCATE
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON %s FROM authenticated', t);
  END LOOP;
END $$;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- Plaid connections: signed-in users can read everything except access_token
-- and item_id. The API routes make every change with the service role key
-- (src/lib/supabase/admin.ts).
REVOKE ALL ON plaid_connections FROM authenticated;
GRANT SELECT (
  connection_id, institution_name, connection_type, status, last_synced_at,
  last_error_code, last_error_message, last_error_at, user_id, inserted_at, updated_at
) ON plaid_connections TO authenticated;

COMMIT;
