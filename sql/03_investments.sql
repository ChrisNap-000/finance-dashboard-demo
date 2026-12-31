-- Investment activity, contribution schedule and holdings. Run after 01.
-- Safe to run again at any time.

BEGIN;


-- ####################################################################
-- Investment transactions and contribution schedule
-- ####################################################################

-- Investment cash flows, so the Investments page can separate market growth
-- from money you put in or took out.
--
--   fct_investment_transactions          Plaid investment activity (deposits,
--                                        withdrawals, dividends, interest, fees,
--                                        buys, sells) plus manual one-off rows.
--   dim_investment_contribution_schedule A recurring contribution entered once
--                                        (used for Retirement, which Plaid can't
--                                        see). It applies until a newer row.
--   get_investment_activity()            Both sources as one dated list, with
--                                        the schedule expanded into payments.


-- ============================================================
-- 1. fct_investment_transactions
-- ============================================================
-- amount is normalized: + = cash into the account, - = cash out.
-- (Plaid's sign is the opposite; scripts/sync-investment-transactions.mjs
-- flips it.)
--
-- flow_class (set by scripts/lib/investment-flow-class.mjs):
--   contribution, withdrawal  money you moved in or out (the only external flows)
--   dividend, interest        income paid by holdings (part of the return)
--   fee                       fees and taxes taken by the account (part of the return)
--   buy, sell                 trades inside the account
--   sweep                     cash moving to/from the money-market sweep fund
--   other                     anything unrecognized; never counted as a flow
--
-- security_id joins buys, sells and dividends to dim_securities. It is NULL
-- on rows synced before the column existed; get_investment_holding_flows()
-- matches those on ticker instead.
CREATE TABLE IF NOT EXISTS fct_investment_transactions (
  investment_transaction_id       SERIAL PRIMARY KEY,
  account_id                      INT4 NOT NULL REFERENCES dim_accounts(account_id),
  plaid_investment_transaction_id TEXT UNIQUE,
  transaction_date                DATE NOT NULL,
  amount                          NUMERIC(14,2) NOT NULL,
  plaid_type                      TEXT,
  plaid_subtype                   TEXT,
  flow_class                      TEXT NOT NULL CHECK (flow_class IN
                                    ('contribution','withdrawal','dividend','interest','fee','buy','sell','sweep','other')),
  is_external_flow                BOOLEAN GENERATED ALWAYS AS (flow_class IN ('contribution','withdrawal')) STORED,
  name                            TEXT,
  security_name                   TEXT,
  ticker                          TEXT,
  quantity                        NUMERIC,
  price                           NUMERIC,
  fees                            NUMERIC,
  source                          TEXT NOT NULL DEFAULT 'plaid' CHECK (source IN ('plaid','manual')),
  notes                           TEXT,
  security_id                     TEXT,
  user_id                         UUID NOT NULL REFERENCES auth.users(id),
  inserted_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- A contribution must bring cash in and a withdrawal must take it out,
  -- so the sign and the class can't disagree.
  CHECK (flow_class <> 'contribution' OR amount >= 0),
  CHECK (flow_class <> 'withdrawal' OR amount <= 0)
);

CREATE INDEX IF NOT EXISTS idx_fct_investment_transactions_account_date
  ON fct_investment_transactions (account_id, transaction_date);

ALTER TABLE fct_investment_transactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON fct_investment_transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON fct_investment_transactions TO service_role;

DROP POLICY IF EXISTS "users_read_own_investment_transactions" ON fct_investment_transactions;
CREATE POLICY "users_read_own_investment_transactions" ON fct_investment_transactions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_investment_transactions" ON fct_investment_transactions;
CREATE POLICY "users_insert_own_investment_transactions" ON fct_investment_transactions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_investment_transactions" ON fct_investment_transactions;
CREATE POLICY "users_update_own_investment_transactions" ON fct_investment_transactions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_delete_own_investment_transactions" ON fct_investment_transactions;
CREATE POLICY "users_delete_own_investment_transactions" ON fct_investment_transactions
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_fct_investment_transactions_updated_at
  BEFORE UPDATE ON fct_investment_transactions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 2. dim_investment_contribution_schedule
-- ============================================================
-- "Starting effective_date, I contribute amount every <frequency>." The row
-- in force on a date is the latest effective_date on or before it, so
-- changing the amount never rewrites earlier months. Set amount = 0 to stop.
--
-- amount is the total that lands in the account per contribution, including
-- any employer match: the match is new money in, not market growth.
--
-- frequency sets the payment dates:
--   payroll      one contribution per paycheck: each distinct date with a
--                posted deposit whose vendor (after overrides) is
--                payroll_vendor. A paycheck split across checking and
--                savings is two deposits on one date, so it counts once.
--                Used for Retirement (payroll_vendor = 'Acme Payroll').
--   monthly      anchor_date, then the same day each month
--   semimonthly  anchor_date and 15 days later, each month
--   biweekly     every 14 days from anchor_date
CREATE TABLE IF NOT EXISTS dim_investment_contribution_schedule (
  schedule_id     SERIAL PRIMARY KEY,
  account_id      INT4 NOT NULL REFERENCES dim_accounts(account_id),
  amount          NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  frequency       TEXT NOT NULL DEFAULT 'payroll' CHECK (frequency IN ('payroll','monthly','semimonthly','biweekly')),
  payroll_vendor  TEXT,
  anchor_date     DATE NOT NULL,
  effective_date  DATE NOT NULL,
  notes           TEXT,
  user_id         UUID NOT NULL REFERENCES auth.users(id),
  inserted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, account_id, effective_date),
  CHECK (frequency <> 'payroll' OR NULLIF(TRIM(payroll_vendor), '') IS NOT NULL)
);

ALTER TABLE dim_investment_contribution_schedule ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_investment_contribution_schedule TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_investment_contribution_schedule TO service_role;

DROP POLICY IF EXISTS "users_read_own_contribution_schedule" ON dim_investment_contribution_schedule;
CREATE POLICY "users_read_own_contribution_schedule" ON dim_investment_contribution_schedule
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_contribution_schedule" ON dim_investment_contribution_schedule;
CREATE POLICY "users_insert_own_contribution_schedule" ON dim_investment_contribution_schedule
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_contribution_schedule" ON dim_investment_contribution_schedule;
CREATE POLICY "users_update_own_contribution_schedule" ON dim_investment_contribution_schedule
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_delete_own_contribution_schedule" ON dim_investment_contribution_schedule;
CREATE POLICY "users_delete_own_contribution_schedule" ON dim_investment_contribution_schedule
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_dim_investment_contribution_schedule_updated_at
  BEFORE UPDATE ON dim_investment_contribution_schedule
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- Save a schedule version. Saving the same account and effective date again
-- updates that version instead of adding a duplicate. anchor_date defaults
-- to the effective date; payroll_vendor is only kept for 'payroll'.
CREATE OR REPLACE FUNCTION upsert_contribution_schedule(
  p_account_id INT,
  p_amount NUMERIC,
  p_frequency TEXT,
  p_effective_date DATE,
  p_anchor_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_payroll_vendor TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO dim_investment_contribution_schedule
    (user_id, account_id, amount, frequency, payroll_vendor, anchor_date, effective_date, notes)
  VALUES (
    auth.uid(),
    p_account_id,
    p_amount,
    p_frequency,
    CASE WHEN p_frequency = 'payroll' THEN NULLIF(TRIM(p_payroll_vendor), '') END,
    COALESCE(p_anchor_date, p_effective_date),
    p_effective_date,
    NULLIF(TRIM(p_notes), '')
  )
  ON CONFLICT (user_id, account_id, effective_date) DO UPDATE SET
    amount = EXCLUDED.amount,
    frequency = EXCLUDED.frequency,
    payroll_vendor = EXCLUDED.payroll_vendor,
    anchor_date = EXCLUDED.anchor_date,
    notes = EXCLUDED.notes;
END;
$$;


-- ============================================================
-- 3. get_investment_activity()
-- ============================================================
-- Every investment activity row from both sources, oldest first:
--   source = 'plaid' | 'manual'  rows of fct_investment_transactions
--   source = 'schedule'          one row per scheduled contribution date up
--                                to today (flow_class 'contribution')
-- Only rows with is_external_flow = true are deposits/withdrawals; the
-- rest are inside the account and already part of the balance change.
--
-- p_user_id: leave NULL in the app (row-level security scopes it). Pass a
-- user id from contexts that bypass RLS (SQL editor, Supabase MCP).
CREATE OR REPLACE FUNCTION get_investment_activity(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (
  activity_id TEXT,
  account_id INT,
  account_name TEXT,
  activity_date DATE,
  amount NUMERIC,
  flow_class TEXT,
  is_external_flow BOOLEAN,
  source TEXT,
  description TEXT,
  ticker TEXT
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  WITH sched AS (
    SELECT
      s.*,
      LEAD(s.effective_date) OVER (
        PARTITION BY s.user_id, s.account_id ORDER BY s.effective_date
      ) AS next_effective_date
    FROM dim_investment_contribution_schedule s
    WHERE p_user_id IS NULL OR s.user_id = p_user_id
  ),
  sched_dates AS (
    SELECT s.schedule_id, s.account_id, s.amount, s.frequency, s.payroll_vendor, d.pay_date
    FROM sched s
    CROSS JOIN LATERAL (
      -- monthly / semimonthly: anchor + n months (computed from the anchor
      -- each time so a 31st anchor doesn't drift), plus +15 days for semimonthly
      SELECT (s.anchor_date + make_interval(months => n))::DATE AS pay_date
      FROM generate_series(0, GREATEST(0, (EXTRACT(YEAR FROM AGE(CURRENT_DATE, s.anchor_date)) * 12
                                           + EXTRACT(MONTH FROM AGE(CURRENT_DATE, s.anchor_date)))::INT + 1)) AS n
      WHERE s.frequency IN ('monthly', 'semimonthly')
      UNION ALL
      SELECT (s.anchor_date + make_interval(months => n))::DATE + 15
      FROM generate_series(0, GREATEST(0, (EXTRACT(YEAR FROM AGE(CURRENT_DATE, s.anchor_date)) * 12
                                           + EXTRACT(MONTH FROM AGE(CURRENT_DATE, s.anchor_date)))::INT + 1)) AS n
      WHERE s.frequency = 'semimonthly'
      UNION ALL
      SELECT s.anchor_date + 14 * n
      FROM generate_series(0, GREATEST(0, (CURRENT_DATE - s.anchor_date) / 14 + 1)) AS n
      WHERE s.frequency = 'biweekly'
      UNION ALL
      -- One per paycheck date, however many accounts the paycheck is split
      -- across. Posted rows only, so a pending deposit and its posted
      -- replacement can't make two dates.
      SELECT DISTINCT t.transaction_date
      FROM fct_transactions t
      LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
      WHERE s.frequency = 'payroll'
        AND t.user_id = s.user_id
        AND t.amount > 0
        AND NOT t.is_pending
        AND COALESCE(ovr.vendor_name, t.vendor_name) = s.payroll_vendor
    ) d
    WHERE s.amount > 0
      AND d.pay_date >= s.effective_date
      AND (s.next_effective_date IS NULL OR d.pay_date < s.next_effective_date)
      AND d.pay_date <= CURRENT_DATE
  )
  SELECT
    'txn-' || t.investment_transaction_id,
    t.account_id,
    a.account_name,
    t.transaction_date,
    t.amount,
    t.flow_class,
    t.is_external_flow,
    t.source,
    COALESCE(t.notes, t.name),
    t.ticker
  FROM fct_investment_transactions t
  JOIN dim_accounts a ON a.account_id = t.account_id
  WHERE p_user_id IS NULL OR t.user_id = p_user_id
  UNION ALL
  SELECT
    'sched-' || sd.schedule_id || '-' || sd.pay_date,
    sd.account_id,
    a.account_name,
    sd.pay_date,
    sd.amount,
    'contribution',
    TRUE,
    'schedule',
    CASE WHEN sd.frequency = 'payroll'
      THEN 'Payroll contribution (' || sd.payroll_vendor || ')'
      ELSE 'Recurring contribution (' || sd.frequency || ')'
    END,
    NULL
  FROM sched_dates sd
  JOIN dim_accounts a ON a.account_id = sd.account_id
  ORDER BY 4, 1;
$$;


-- ####################################################################
-- Securities and holdings
-- ####################################################################

-- Investments by holding: what each Plaid investment account holds, one
-- snapshot per month.
--
--   dim_securities                   One row per security (fund, ETF, stock,
--                                    money-market fund). Shared across
--                                    accounts: a fund held in two accounts
--                                    is one row here.
--   fct_investment_holdings_snapshot One row per account per security per
--                                    snapshot date. account_id ties each
--                                    holding to its account.
--   get_investment_holdings()        Snapshot rows with security and account
--                                    names, for the Holdings page.
--   get_investment_holding_flows()   Buys, sells, dividends and interest per
--                                    holding, for per-holding returns.
--
--   dim_accounts ──< fct_investment_holdings_snapshot >── dim_securities


-- ============================================================
-- 1. dim_securities
-- ============================================================
-- security_id is Plaid's id. security_type is Plaid's type: cash, equity,
-- etf, mutual fund, fixed income, derivative, cryptocurrency, loan, other.
-- A money-market sweep fund (Lakeside's VMFXX) comes back with
-- is_cash_equivalent = true.
CREATE TABLE IF NOT EXISTS dim_securities (
  security_id         TEXT PRIMARY KEY,
  ticker              TEXT,
  name                TEXT,
  security_type       TEXT,
  is_cash_equivalent  BOOLEAN NOT NULL DEFAULT FALSE,
  user_id             UUID NOT NULL REFERENCES auth.users(id),
  inserted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dim_securities_ticker ON dim_securities (ticker);

ALTER TABLE dim_securities ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_securities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_securities TO service_role;

DROP POLICY IF EXISTS "users_read_own_securities" ON dim_securities;
CREATE POLICY "users_read_own_securities" ON dim_securities
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_securities" ON dim_securities;
CREATE POLICY "users_insert_own_securities" ON dim_securities
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_securities" ON dim_securities;
CREATE POLICY "users_update_own_securities" ON dim_securities
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_delete_own_securities" ON dim_securities;
CREATE POLICY "users_delete_own_securities" ON dim_securities
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_dim_securities_updated_at
  BEFORE UPDATE ON dim_securities
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 2. fct_investment_holdings_snapshot
-- ============================================================
-- Written by scripts/sync-investment-balances.mjs on the same date as the
-- monthly balance snapshot in dim_starting_balances. The values of one
-- account's holdings on a date add up to (about) that account's balance.
-- cost_basis is what the brokerage reports; NULL when it doesn't.
CREATE TABLE IF NOT EXISTS fct_investment_holdings_snapshot (
  holding_snapshot_id  SERIAL PRIMARY KEY,
  account_id           INT4 NOT NULL REFERENCES dim_accounts(account_id),
  security_id          TEXT NOT NULL REFERENCES dim_securities(security_id),
  snapshot_date        DATE NOT NULL,
  quantity             NUMERIC,
  price                NUMERIC,
  value                NUMERIC(14,2) NOT NULL,
  cost_basis           NUMERIC(14,2),
  user_id              UUID NOT NULL REFERENCES auth.users(id),
  inserted_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, security_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_fct_investment_holdings_snapshot_account_date
  ON fct_investment_holdings_snapshot (account_id, snapshot_date);

ALTER TABLE fct_investment_holdings_snapshot ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON fct_investment_holdings_snapshot TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON fct_investment_holdings_snapshot TO service_role;

DROP POLICY IF EXISTS "users_read_own_holdings_snapshot" ON fct_investment_holdings_snapshot;
CREATE POLICY "users_read_own_holdings_snapshot" ON fct_investment_holdings_snapshot
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_holdings_snapshot" ON fct_investment_holdings_snapshot;
CREATE POLICY "users_insert_own_holdings_snapshot" ON fct_investment_holdings_snapshot
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_holdings_snapshot" ON fct_investment_holdings_snapshot;
CREATE POLICY "users_update_own_holdings_snapshot" ON fct_investment_holdings_snapshot
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_delete_own_holdings_snapshot" ON fct_investment_holdings_snapshot;
CREATE POLICY "users_delete_own_holdings_snapshot" ON fct_investment_holdings_snapshot
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_fct_investment_holdings_snapshot_updated_at
  BEFORE UPDATE ON fct_investment_holdings_snapshot
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 3. get_investment_holdings()
-- ============================================================
-- Every holdings snapshot row with its security and account, oldest first.
-- p_user_id: leave NULL in the app (row-level security scopes it). Pass a
-- user id from contexts that bypass RLS (SQL editor, Supabase MCP).
CREATE OR REPLACE FUNCTION get_investment_holdings(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (
  account_id INT,
  account_name TEXT,
  security_id TEXT,
  ticker TEXT,
  security_name TEXT,
  security_type TEXT,
  is_cash_equivalent BOOLEAN,
  snapshot_date DATE,
  quantity NUMERIC,
  price NUMERIC,
  value NUMERIC,
  cost_basis NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    h.account_id,
    a.account_name,
    h.security_id,
    s.ticker,
    s.name,
    s.security_type,
    s.is_cash_equivalent,
    h.snapshot_date,
    h.quantity,
    h.price,
    h.value,
    h.cost_basis
  FROM fct_investment_holdings_snapshot h
  JOIN dim_securities s ON s.security_id = h.security_id
  JOIN dim_accounts a ON a.account_id = h.account_id
  WHERE p_user_id IS NULL OR h.user_id = p_user_id
  ORDER BY h.snapshot_date, a.account_name, s.ticker;
$$;


-- ============================================================
-- 4. get_investment_holding_flows()
-- ============================================================
-- Investment transactions that belong to a holding: buy, sell, dividend,
-- interest, fee and sweep rows with a security. amount keeps the account's
-- sign (+ = cash into the account), so for the holding:
--   buy  (amount < 0)  money into the holding
--   sell (amount > 0)  money out of the holding
--   dividend/interest  income the holding paid out
-- security_id is the stored one, or for rows synced before the column
-- existed, the security with the same ticker.
CREATE OR REPLACE FUNCTION get_investment_holding_flows(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (
  account_id INT,
  security_id TEXT,
  transaction_date DATE,
  amount NUMERIC,
  flow_class TEXT
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    t.account_id,
    COALESCE(t.security_id, (
      SELECT s.security_id
      FROM dim_securities s
      WHERE s.ticker = t.ticker AND s.user_id = t.user_id
      ORDER BY s.security_id
      LIMIT 1
    )) AS security_id,
    t.transaction_date,
    t.amount,
    t.flow_class
  FROM fct_investment_transactions t
  WHERE (p_user_id IS NULL OR t.user_id = p_user_id)
    AND t.flow_class IN ('buy', 'sell', 'dividend', 'interest', 'fee', 'sweep')
    AND (t.security_id IS NOT NULL OR t.ticker IS NOT NULL)
  ORDER BY t.transaction_date;
$$;


-- Inserting into a table with a SERIAL id also needs its sequence
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

COMMIT;
