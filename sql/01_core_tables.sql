-- Core tables: accounts, loans, transactions, balances, overrides, Plaid
-- connections and keep-alive, plus the triggers and functions they use.
--
-- REBUILDING THE DATABASE
-- Run 01, 02, 03, 04, 05, 06, 08 in order, then 06 once more, in the Supabase
-- SQL editor. The second 06 covers the tables 08 adds. Every file
-- is safe to run again at any time: it never deletes or changes saved rows, and
-- each one runs as a single transaction, so a failure leaves nothing half done.
-- The files rebuild the structure only. Your data comes from a backup: load it
-- after that, then run 07_after_restore.sql.
--
-- CHANGING A TABLE LATER
-- CREATE TABLE IF NOT EXISTS skips a table that already exists, so a column
-- added below reaches a new database but not the live one. Add the column to
-- the CREATE TABLE here, and run this once on the live database:
--   ALTER TABLE <table> ADD COLUMN IF NOT EXISTS <column> <type>;
-- To change a function's arguments or return columns, drop the old version on
-- the live database first: DROP FUNCTION <name>(<old argument types>);
--
-- ACCESS
-- Row-level security decides which rows a user sees. The GRANT lines let the
-- app reach the table at all: new Supabase projects no longer do that
-- automatically. authenticated = signed-in users, service_role = the sync
-- scripts and server code.

BEGIN;


-- ####################################################################
-- Trigger functions
-- ####################################################################

-- Sets updated_at, but only when another column really changed. The sync
-- scripts upsert every row Plaid returns in their lookback window, so without
-- the check every one of those rows would look new on every run. An UPDATE that
-- sets only updated_at keeps the value it was given.
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
    NEW.updated_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Gives known vendors one name however the raw text arrives (manual entry,
-- Plaid sync, direct SQL).
CREATE OR REPLACE FUNCTION normalize_vendor_name()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.vendor_name ILIKE '%ACME CORP%' THEN
    NEW.vendor_name := 'Acme Payroll';
  ELSIF NEW.vendor_name ILIKE '%CORNER CAFE%' THEN
    NEW.vendor_name := 'Corner Cafe';
  ELSIF NEW.vendor_name ILIKE '%SIDE JOB PAYROLL%' THEN
    NEW.vendor_name := 'Side Job Payroll';
  END IF;
  RETURN NEW;
END;
$$;


-- ####################################################################
-- Accounts
-- ####################################################################

CREATE TABLE IF NOT EXISTS dim_accounts (
  account_id    SERIAL PRIMARY KEY,
  account_name  TEXT NOT NULL,
  account_type  TEXT NOT NULL,
  user_id       UUID NOT NULL REFERENCES auth.users(id),
  inserted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_dim_accounts_updated_at
  BEFORE UPDATE ON dim_accounts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Read only: the app never adds or edits accounts
ALTER TABLE dim_accounts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON dim_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_accounts TO service_role;

DROP POLICY IF EXISTS "users can read own accounts" ON dim_accounts;
CREATE POLICY "users can read own accounts" ON dim_accounts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);


-- ####################################################################
-- Loans and mortgages
-- ####################################################################

-- Both loan types share one table, filtered by loan_type. balance is the
-- original principal. The loan functions are in 02_loans.sql.
CREATE TABLE IF NOT EXISTS dim_loans (
  loan_id        SERIAL PRIMARY KEY,
  loan_name      TEXT NOT NULL,
  loan_type      TEXT NOT NULL CHECK (loan_type IN ('loan', 'mortgage')),
  is_mortgage    BOOLEAN NOT NULL DEFAULT FALSE,
  balance        NUMERIC NOT NULL,
  interest_rate  NUMERIC NOT NULL,
  term_months    INT NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  user_id        UUID NOT NULL REFERENCES auth.users(id),
  inserted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_dim_loans_updated_at
  BEFORE UPDATE ON dim_loans
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE dim_loans ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON dim_loans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_loans TO service_role;

DROP POLICY IF EXISTS "users_read_own_loans" ON dim_loans;
CREATE POLICY "users_read_own_loans" ON dim_loans
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_loans" ON dim_loans;
CREATE POLICY "users_insert_own_loans" ON dim_loans
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_loans" ON dim_loans;
CREATE POLICY "users_update_own_loans" ON dim_loans
  FOR UPDATE USING (auth.uid() = user_id);


-- ####################################################################
-- Transactions
-- ####################################################################

-- is_pending lets the Plaid sync store pending transactions and promote them
-- to posted in place. The sync logic is in
-- scripts/sync-transactions.mjs. Manual entries are posted.
CREATE TABLE IF NOT EXISTS fct_transactions (
  transaction_id        SERIAL PRIMARY KEY,
  transaction_date      DATE NOT NULL,
  account_id            INT NOT NULL REFERENCES dim_accounts(account_id),
  transaction_type      TEXT NOT NULL,
  vendor_name           TEXT,
  amount                NUMERIC NOT NULL,
  category              TEXT,
  check_number          TEXT,
  notes                 TEXT,
  plaid_transaction_id  TEXT UNIQUE,
  loan_id               INT REFERENCES dim_loans(loan_id),
  is_pending            BOOLEAN NOT NULL DEFAULT FALSE,
  user_id               UUID NOT NULL REFERENCES auth.users(id),
  inserted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The sync's cleanup step looks up pending rows by account
CREATE INDEX IF NOT EXISTS idx_fct_transactions_pending
  ON fct_transactions (account_id)
  WHERE is_pending;

CREATE OR REPLACE TRIGGER trg_normalize_vendor_name
  BEFORE INSERT OR UPDATE OF vendor_name ON fct_transactions
  FOR EACH ROW EXECUTE FUNCTION normalize_vendor_name();

-- BEFORE triggers run in name order. The zz_ prefix keeps this one last, so it
-- compares the row after trg_normalize_vendor_name has cleaned the name.
CREATE OR REPLACE TRIGGER trg_zz_fct_transactions_updated_at
  BEFORE UPDATE ON fct_transactions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE fct_transactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON fct_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON fct_transactions TO service_role;

DROP POLICY IF EXISTS "users can read own transactions" ON fct_transactions;
CREATE POLICY "users can read own transactions" ON fct_transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users can insert own transactions" ON fct_transactions;
CREATE POLICY "users can insert own transactions" ON fct_transactions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- Needed to tag a transaction with a loan
DROP POLICY IF EXISTS "users_update_own_transactions" ON fct_transactions;
CREATE POLICY "users_update_own_transactions" ON fct_transactions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);


-- ####################################################################
-- Starting balances
-- ####################################################################

CREATE TABLE IF NOT EXISTS dim_starting_balances (
  starting_balance_id  SERIAL PRIMARY KEY,
  account_id           INT NOT NULL REFERENCES dim_accounts(account_id),
  balance              NUMERIC NOT NULL,
  recorded_date        DATE NOT NULL,
  notes                TEXT,
  user_id              UUID NOT NULL REFERENCES auth.users(id),
  inserted_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_dim_starting_balances_updated_at
  BEFORE UPDATE ON dim_starting_balances
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE dim_starting_balances ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON dim_starting_balances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_starting_balances TO service_role;

DROP POLICY IF EXISTS "users can read own balances" ON dim_starting_balances;
CREATE POLICY "users can read own balances" ON dim_starting_balances
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users can insert own balances" ON dim_starting_balances;
CREATE POLICY "users can insert own balances" ON dim_starting_balances
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);


-- ####################################################################
-- Transaction overrides
-- ####################################################################

-- User edits, 1:1 with fct_transactions. NULL = no override, non-null = use
-- this value. The app COALESCEs these over the base fct_transactions values.
CREATE TABLE IF NOT EXISTS transaction_overrides (
  override_id       SERIAL PRIMARY KEY,
  transaction_id    INT NOT NULL UNIQUE REFERENCES fct_transactions(transaction_id),
  transaction_type  TEXT,
  vendor_name       TEXT,
  category          TEXT,
  notes             TEXT,
  pnl_override      BOOLEAN,
  user_id           UUID NOT NULL REFERENCES auth.users(id),
  edited_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE transaction_overrides ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON transaction_overrides TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON transaction_overrides TO service_role;

DROP POLICY IF EXISTS "users_read_own_overrides" ON transaction_overrides;
CREATE POLICY "users_read_own_overrides" ON transaction_overrides
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_overrides" ON transaction_overrides;
CREATE POLICY "users_insert_own_overrides" ON transaction_overrides
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_overrides" ON transaction_overrides;
CREATE POLICY "users_update_own_overrides" ON transaction_overrides
  FOR UPDATE USING (auth.uid() = user_id);

-- Upsert function: update one field without wiping others
CREATE OR REPLACE FUNCTION upsert_transaction_override(
  p_transaction_id INT,
  p_transaction_type TEXT DEFAULT NULL,
  p_vendor_name TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO transaction_overrides (transaction_id, transaction_type, vendor_name, category, notes, user_id)
  VALUES (p_transaction_id, p_transaction_type, p_vendor_name, p_category, p_notes, auth.uid())
  ON CONFLICT (transaction_id) DO UPDATE SET
    transaction_type = COALESCE(EXCLUDED.transaction_type, transaction_overrides.transaction_type),
    vendor_name = COALESCE(EXCLUDED.vendor_name, transaction_overrides.vendor_name),
    category = COALESCE(EXCLUDED.category, transaction_overrides.category),
    notes = COALESCE(EXCLUDED.notes, transaction_overrides.notes),
    edited_at = NOW();
END;
$$;

-- Set (or reset) the manual P&L inclusion override on one field, without
-- disturbing any other override fields. Unlike upsert_transaction_override
-- above, this does a direct SET rather than COALESCE, because NULL is a
-- meaningful target value here (reset to "let the automatic rule decide"),
-- not "leave unchanged".
CREATE OR REPLACE FUNCTION set_transaction_pnl_override(
  p_transaction_id INT,
  p_pnl_override BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO transaction_overrides (transaction_id, pnl_override, user_id)
  VALUES (p_transaction_id, p_pnl_override, auth.uid())
  ON CONFLICT (transaction_id) DO UPDATE SET
    pnl_override = EXCLUDED.pnl_override,
    edited_at = NOW();
END;
$$;


-- ####################################################################
-- Running balance view
-- ####################################################################

-- Used by Ask Claude. security_invoker = on runs it with the querying user's
-- permissions, so row-level security on the tables still applies.
CREATE OR REPLACE VIEW vw_transactions_with_balance
WITH (security_invoker = on) AS
WITH latest_seeds AS (
    SELECT DISTINCT ON (account_id)
        account_id,
        balance       AS seed_balance,
        recorded_date AS seed_date
    FROM dim_starting_balances
    ORDER BY account_id, recorded_date DESC
)
SELECT
    t.transaction_date,
    a.account_name,
    t.transaction_type,
    t.vendor_name,
    t.amount,
    t.category,
    t.check_number,
    t.notes,
    -- Posted rows only: pending amounts add 0 to the running sum and pending
    -- rows get NULL, so posted rows' balances match the bank's posted balance.
    -- Rows on or before the seed date also add 0: the seed already includes them.
    CASE
        WHEN t.transaction_date > s.seed_date AND NOT t.is_pending THEN
            s.seed_balance + SUM(CASE WHEN t.is_pending OR t.transaction_date <= s.seed_date THEN 0 ELSE t.amount END) OVER (
                PARTITION BY t.account_id
                ORDER BY t.transaction_date, t.transaction_id
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            )
        ELSE NULL::numeric
    END AS running_balance,
    t.user_id,
    t.is_pending
FROM fct_transactions t
JOIN dim_accounts a         ON a.account_id = t.account_id
LEFT JOIN latest_seeds s    ON s.account_id = t.account_id;

GRANT SELECT ON vw_transactions_with_balance TO authenticated, service_role;


-- ####################################################################
-- Plaid connections
-- ####################################################################

-- Access tokens, so they can be managed from the app and read by GitHub
-- Actions. The sync scripts (scripts/lib/connection-status.mjs) write the last
-- four columns after every run, and the Connections page reads them to show
-- "Last synced" and a Reconnect button:
--   last_synced_at      last run where Plaid returned data for this connection
--   last_error_code     Plaid error_code from the last failed run, e.g.
--                       ITEM_LOGIN_REQUIRED; NULL once a run succeeds
--   last_error_message  Plaid's error_message for that error
--   last_error_at       when that error happened
CREATE TABLE IF NOT EXISTS plaid_connections (
  connection_id       SERIAL PRIMARY KEY,
  access_token        TEXT NOT NULL,
  item_id             TEXT NOT NULL,
  institution_name    TEXT,
  connection_type     TEXT NOT NULL CHECK (connection_type IN ('bank', 'investment')),
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disconnected')),
  last_synced_at      TIMESTAMPTZ,
  last_error_code     TEXT,
  last_error_message  TEXT,
  last_error_at       TIMESTAMPTZ,
  user_id             UUID NOT NULL REFERENCES auth.users(id),
  inserted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_plaid_connections_updated_at
  BEFORE UPDATE ON plaid_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE plaid_connections ENABLE ROW LEVEL SECURITY;
-- Only the server may read access_token. sql/06_sync_and_server.sql lets
-- signed-in users read the other columns.
GRANT SELECT, INSERT, UPDATE, DELETE ON plaid_connections TO service_role;

DROP POLICY IF EXISTS "Users see own connections" ON plaid_connections;
CREATE POLICY "Users see own connections" ON plaid_connections
  FOR ALL USING (auth.uid() = user_id);


-- ####################################################################
-- Keep-alive
-- ####################################################################

CREATE TABLE IF NOT EXISTS keep_alive (
  id         INT PRIMARY KEY DEFAULT 1,
  last_ping  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_id    UUID DEFAULT auth.uid()
);

INSERT INTO keep_alive (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- The one table without row-level security: the keep-alive workflow updates it
-- with the public key and no signed-in user. So that key may only find the row
-- by id and update last_ping, nothing else.
ALTER TABLE keep_alive DISABLE ROW LEVEL SECURITY;
REVOKE ALL ON keep_alive FROM PUBLIC, anon, authenticated;
GRANT SELECT (id), UPDATE (last_ping) ON keep_alive TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON keep_alive TO service_role;


-- Inserting into a table with a SERIAL id also needs its sequence
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

COMMIT;
