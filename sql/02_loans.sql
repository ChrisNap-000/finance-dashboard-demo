-- Loan and mortgage functions. Run after 01, which creates dim_loans.
-- Safe to run again at any time.

BEGIN;


-- Get all active loans with total paid and remaining balance.
-- Pending payments count toward total_paid only when p_include_pending is
-- TRUE; the filter sits in the JOIN so loans with no payments still show.
CREATE OR REPLACE FUNCTION get_active_loans(
  p_loan_type TEXT DEFAULT NULL,
  p_include_pending BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  id INT,
  loan_name TEXT,
  loan_type TEXT,
  is_mortgage BOOLEAN,
  balance NUMERIC,
  interest_rate NUMERIC,
  term_months INT,
  is_active BOOLEAN,
  total_paid NUMERIC,
  remaining_balance NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    l.loan_id AS id,
    l.loan_name,
    l.loan_type,
    l.is_mortgage,
    l.balance,
    l.interest_rate,
    l.term_months,
    l.is_active,
    COALESCE(ABS(SUM(t.amount)), 0) AS total_paid,
    l.balance - COALESCE(ABS(SUM(t.amount)), 0) AS remaining_balance
  FROM dim_loans l
  LEFT JOIN fct_transactions t
    ON t.loan_id = l.loan_id
    AND (p_include_pending OR NOT t.is_pending)
  WHERE l.is_active = TRUE
    AND (p_loan_type IS NULL OR l.loan_type = p_loan_type)
  GROUP BY l.loan_id, l.loan_name, l.loan_type, l.is_mortgage, l.balance,
           l.interest_rate, l.term_months, l.is_active
  ORDER BY l.loan_name;
$$;

-- Get transactions tagged to a specific loan.
CREATE OR REPLACE FUNCTION get_loan_transactions(
  p_loan_id INT,
  p_include_pending BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  transaction_id INT,
  transaction_date DATE,
  account_name TEXT,
  transaction_type TEXT,
  vendor_name TEXT,
  amount NUMERIC,
  category TEXT,
  notes TEXT,
  is_pending BOOLEAN
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    t.transaction_id AS transaction_id,
    t.transaction_date,
    a.account_name,
    COALESCE(ovr.transaction_type, t.transaction_type) AS transaction_type,
    COALESCE(ovr.vendor_name, t.vendor_name) AS vendor_name,
    t.amount,
    COALESCE(ovr.category, t.category) AS category,
    COALESCE(ovr.notes, t.notes) AS notes,
    t.is_pending
  FROM fct_transactions t
  JOIN dim_accounts a ON a.account_id = t.account_id
  LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
  WHERE t.loan_id = p_loan_id
    AND (p_include_pending OR NOT t.is_pending)
  ORDER BY t.transaction_date DESC;
$$;

-- Update the loan tag on a transaction
CREATE OR REPLACE FUNCTION update_transaction_loan_id(
  p_transaction_id INT,
  p_loan_id INT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE fct_transactions
  SET loan_id = p_loan_id
  WHERE transaction_id = p_transaction_id
    AND user_id = auth.uid();
END;
$$;

COMMIT;
