-- Budgets, and charges marked "not a subscription". Run after 01 to 04.
-- Safe to run again at any time: saved budgets and flags are kept.

BEGIN;


-- ####################################################################
-- Budgets
-- ####################################################################

-- Monthly category budgets, effective-dated (table dim_budget).
-- Each row says "starting in effective_month, budget this much for this
-- category". The budget in force for a month is the row with the latest
-- effective_month on or before it, so changing a budget never rewrites how
-- earlier months are judged. To stop budgeting a category, add a row with
-- budget_amount = 0.
--
-- category is free text matched to the effective transaction category
-- (COALESCE(ovr.category, t.category)), the same way fct_transactions and
-- transaction_overrides store it. The app offers the categories returned by
-- get_budget_category_options() below.
CREATE TABLE IF NOT EXISTS dim_budget (
  budget_id        SERIAL PRIMARY KEY,
  category         TEXT NOT NULL,
  budget_amount    NUMERIC(12,2) NOT NULL CHECK (budget_amount >= 0),
  effective_month  DATE NOT NULL CHECK (EXTRACT(DAY FROM effective_month) = 1),
  notes            TEXT,
  user_id          UUID NOT NULL REFERENCES auth.users(id),
  inserted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, category, effective_month)
);

ALTER TABLE dim_budget ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_budget TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON dim_budget TO service_role;

DROP POLICY IF EXISTS "users_read_own_budgets" ON dim_budget;
CREATE POLICY "users_read_own_budgets" ON dim_budget
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_budgets" ON dim_budget;
CREATE POLICY "users_insert_own_budgets" ON dim_budget
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_budgets" ON dim_budget;
CREATE POLICY "users_update_own_budgets" ON dim_budget
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_delete_own_budgets" ON dim_budget;
CREATE POLICY "users_delete_own_budgets" ON dim_budget
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_dim_budget_updated_at
  BEFORE UPDATE ON dim_budget
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- Save a budget version. Saving the same category and month again updates
-- that version instead of adding a duplicate. Any date in the month is
-- accepted and snapped to the first of the month. The category is stored
-- exactly as given (not trimmed) so it matches the transaction text.
CREATE OR REPLACE FUNCTION upsert_budget(
  p_category TEXT,
  p_budget_amount NUMERIC,
  p_effective_month DATE,
  p_notes TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO dim_budget (user_id, category, budget_amount, effective_month, notes)
  VALUES (
    auth.uid(),
    p_category,
    p_budget_amount,
    DATE_TRUNC('month', p_effective_month)::DATE,
    NULLIF(TRIM(p_notes), '')
  )
  ON CONFLICT (user_id, category, effective_month) DO UPDATE SET
    budget_amount = EXCLUDED.budget_amount,
    notes = EXCLUDED.notes;
END;
$$;


-- Categories that can be budgeted: every distinct expense category, using
-- the same rules as the spending a budget is measured against (category and
-- type after overrides, Expense type only, is_pnl_included). So a budget
-- always uses the exact text its spending carries (Plaid names like
-- RENT_AND_UTILITIES included), and income or transfer categories never
-- appear. Pending rows count too, since a category seen only on a pending
-- transaction is still worth budgeting.
CREATE OR REPLACE FUNCTION get_budget_category_options()
RETURNS TABLE (category TEXT)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT COALESCE(ovr.category, t.category) AS category
  FROM fct_transactions t
  JOIN dim_accounts a ON a.account_id = t.account_id
  LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
  WHERE COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense'
    AND is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name))
    AND NULLIF(TRIM(COALESCE(ovr.category, t.category)), '') IS NOT NULL
  ORDER BY 1;
$$;


-- Budget vs actual spending per category for one month. The app computes
-- this client-side from get_pnl_breakdown; this function is for Ask Claude,
-- the budget skill, and ad hoc checks in the SQL editor:
--   SELECT * FROM get_budget_vs_actual(2026, 10);
-- Spending follows the same rules as get_pnl_breakdown (overrides,
-- is_pnl_included, Expense type, pending toggle). Categories with spending
-- but no budget come back with budget_amount NULL.
-- p_user_id: leave NULL in the app (row-level security scopes it). Pass a
-- user id when calling from a context that bypasses RLS, such as the SQL
-- editor or the Supabase MCP, or every user's rows are mixed together.
CREATE OR REPLACE FUNCTION get_budget_vs_actual(
  p_year INT,
  p_month INT,
  p_include_pending BOOLEAN DEFAULT FALSE,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  category TEXT,
  budget_amount NUMERIC,
  effective_month DATE,
  spent NUMERIC,
  remaining NUMERIC,
  pct_used NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  WITH month_start AS (
    SELECT MAKE_DATE(p_year, p_month, 1) AS d
  ),
  current_budgets AS (
    SELECT DISTINCT ON (b.category)
      b.category, b.budget_amount, b.effective_month
    FROM dim_budget b, month_start m
    WHERE b.effective_month <= m.d
      AND (p_user_id IS NULL OR b.user_id = p_user_id)
    ORDER BY b.category, b.effective_month DESC
  ),
  actuals AS (
    SELECT
      COALESCE(ovr.category, t.category, 'Uncategorized') AS category,
      -SUM(t.amount) AS spent
    FROM fct_transactions t
    JOIN dim_accounts a ON a.account_id = t.account_id
    LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
    WHERE
      is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name))
      AND COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense'
      AND (p_include_pending OR NOT t.is_pending)
      AND (p_user_id IS NULL OR t.user_id = p_user_id)
      AND EXTRACT(YEAR FROM t.transaction_date)::INT = p_year
      AND EXTRACT(MONTH FROM t.transaction_date)::INT = p_month
    GROUP BY 1
  )
  SELECT
    COALESCE(cb.category, ac.category) AS category,
    NULLIF(cb.budget_amount, 0) AS budget_amount,
    cb.effective_month,
    COALESCE(ac.spent, 0) AS spent,
    NULLIF(cb.budget_amount, 0) - COALESCE(ac.spent, 0) AS remaining,
    ROUND(COALESCE(ac.spent, 0) / NULLIF(cb.budget_amount, 0) * 100, 1) AS pct_used
  FROM current_budgets cb
  FULL OUTER JOIN actuals ac ON ac.category = cb.category
  -- A 0 budget means "no longer budgeted": hide it unless there's spending.
  WHERE COALESCE(cb.budget_amount, 0) > 0 OR COALESCE(ac.spent, 0) <> 0
  ORDER BY (cb.budget_amount IS NULL OR cb.budget_amount = 0), pct_used DESC NULLS LAST, category;
$$;


-- ####################################################################
-- Subscription exclusions
-- ####################################################################

-- Recurring charges the user marked "not a subscription" on the Subscriptions
-- tab (table subscription_exclusions).
--
-- Recurring charges are detected in the browser and have no stored id, so
-- marking one flags each of its transactions (one row each): any detected
-- charge that contains a flagged transaction is left out.
-- New purchases stay hidden while they're detected as part of the same charge;
-- if they're detected on their own (say, a new price amid one-off purchases),
-- they show up again and can be marked too.
--
-- A flag only affects the Subscriptions tab. Spending, budgets and P&L still
-- count the transaction. The app never deletes rows: restoring a charge
-- sets is_excluded = FALSE, and marking it again sets it back to TRUE.
-- updated_at records when that last happened.
CREATE TABLE IF NOT EXISTS subscription_exclusions (
  -- CASCADE so the sync can still delete a pending transaction that drops off
  transaction_id  INT PRIMARY KEY REFERENCES fct_transactions(transaction_id) ON DELETE CASCADE,
  is_excluded     BOOLEAN NOT NULL DEFAULT TRUE,
  user_id         UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  inserted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE subscription_exclusions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON subscription_exclusions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON subscription_exclusions TO service_role;

DROP POLICY IF EXISTS "users_read_own_subscription_exclusions" ON subscription_exclusions;
CREATE POLICY "users_read_own_subscription_exclusions" ON subscription_exclusions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_subscription_exclusions" ON subscription_exclusions;
CREATE POLICY "users_insert_own_subscription_exclusions" ON subscription_exclusions
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    -- Only the user's own transactions can be flagged
    AND EXISTS (
      SELECT 1 FROM fct_transactions t
      WHERE t.transaction_id = subscription_exclusions.transaction_id
        AND t.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "users_update_own_subscription_exclusions" ON subscription_exclusions;
CREATE POLICY "users_update_own_subscription_exclusions" ON subscription_exclusions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM fct_transactions t
      WHERE t.transaction_id = subscription_exclusions.transaction_id
        AND t.user_id = auth.uid()
    )
  );

CREATE OR REPLACE TRIGGER trg_subscription_exclusions_updated_at
  BEFORE UPDATE ON subscription_exclusions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- Inserting into a table with a SERIAL id also needs its sequence
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

COMMIT;
