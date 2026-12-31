-- ============================================================
-- Application SQL Functions. Run after 01 to 03.
-- Safe to run again at any time.
--
-- All business logic lives here. The app calls these via RPC.
-- Filters (years, months, days, types) are passed as arrays.
-- RLS handles user scoping automatically (SECURITY INVOKER).
--
-- Override pattern: LEFT JOIN transaction_overrides, then
-- COALESCE(override_value, base_value) for editable columns.
--
-- Pending pattern: every function that reads fct_transactions takes
-- p_include_pending (default FALSE) and filters with
-- (p_include_pending OR NOT t.is_pending), so callers that don't pass it
-- see posted transactions only.
-- ============================================================

BEGIN;


-- 0. P&L INCLUSION RULE
-- Single source of truth for whether a transaction counts toward
-- Net Cash Flow / KPIs / P&L / Monthly Analysis. A non-null
-- pnl_override (manually set per-transaction) always wins; otherwise
-- falls back to the automatic exclusion rule (Rewards Card CC payments
-- received, CC Payment type, internal transfers, investment accounts).
-- ============================================================
CREATE OR REPLACE FUNCTION is_pnl_included(
    p_pnl_override BOOLEAN,
    p_account_name TEXT,
    p_amount NUMERIC,
    p_transaction_type TEXT,
    p_vendor_name TEXT
)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE(
        p_pnl_override,
        NOT (p_account_name = 'Rewards Card' AND p_amount > 0)
        AND UPPER(p_transaction_type) != 'CC PAYMENT'
        AND p_vendor_name NOT ILIKE '%Transfer to CC%'
        AND p_account_name NOT IN ('Northfield', 'Lakeside', 'Retirement')
    );
$$;


-- 1. ACCOUNT BALANCES
-- Returns current balance per account.
-- Balance = latest seed balance + SUM(transactions after seed date)
-- ============================================================

CREATE OR REPLACE FUNCTION get_account_balances(
    p_include_pending BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
    account_name TEXT,
    current_balance NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        a.account_name,
        (
            SELECT sb.balance
            FROM dim_starting_balances sb
            WHERE sb.account_id = a.account_id
            ORDER BY sb.recorded_date DESC
            LIMIT 1
        ) + COALESCE(
            (SELECT SUM(t.amount)
             FROM fct_transactions t
             WHERE t.account_id = a.account_id
               AND (p_include_pending OR NOT t.is_pending)
               AND t.transaction_date > (
                   SELECT MAX(sb2.recorded_date)
                   FROM dim_starting_balances sb2
                   WHERE sb2.account_id = a.account_id
               )
            ), 0
        ) AS current_balance
    FROM dim_accounts a
    ORDER BY a.account_name;
$$;


-- 2. DASHBOARD KPIs
-- Returns income, spending, net cash flow for given filters.
-- Uses COALESCE with transaction_overrides for type overrides.
-- ============================================================

CREATE OR REPLACE FUNCTION get_dashboard_kpis(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL,
    p_types TEXT[] DEFAULT NULL,
    p_include_pending BOOLEAN DEFAULT FALSE,
    p_days INT[] DEFAULT NULL
)
RETURNS TABLE (
    income NUMERIC,
    spending NUMERIC,
    net_cash_flow NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) IN ('Interest', 'Income') THEN t.amount
        END), 0) AS income,
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense' THEN t.amount
        END), 0) AS spending,
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) IN ('Interest', 'Income') THEN t.amount
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense' THEN t.amount
        END), 0) AS net_cash_flow
    FROM fct_transactions t
    JOIN dim_accounts a ON a.account_id = t.account_id
    LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
    WHERE
        is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name))
        AND (p_include_pending OR NOT t.is_pending)
        AND (p_years IS NULL OR EXTRACT(YEAR FROM t.transaction_date)::INT = ANY(p_years))
        AND (p_months IS NULL OR EXTRACT(MONTH FROM t.transaction_date)::INT = ANY(p_months))

        AND (p_days IS NULL OR EXTRACT(DAY FROM t.transaction_date)::INT = ANY(p_days))
        AND (p_types IS NULL OR COALESCE(ovr.transaction_type, t.transaction_type) = ANY(p_types));
$$;


-- 3. MONTHLY CASH FLOW
-- Returns net cash flow per month for the bar chart.
-- ============================================================

CREATE OR REPLACE FUNCTION get_monthly_cashflow(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL,
    p_types TEXT[] DEFAULT NULL,
    p_include_pending BOOLEAN DEFAULT FALSE,
    p_days INT[] DEFAULT NULL
)
RETURNS TABLE (
    month_label TEXT,
    sort_key TEXT,
    income NUMERIC,
    spending NUMERIC,
    net NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        TO_CHAR(t.transaction_date, 'Mon YYYY') AS month_label,
        TO_CHAR(t.transaction_date, 'YYYY-MM') AS sort_key,
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) IN ('Interest', 'Income') THEN t.amount
        END), 0) AS income,
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense' THEN t.amount
        END), 0) AS spending,
        COALESCE(SUM(CASE
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) IN ('Interest', 'Income') THEN t.amount
            WHEN COALESCE(ovr.transaction_type, t.transaction_type) = 'Expense' THEN t.amount
        END), 0) AS net
    FROM fct_transactions t
    JOIN dim_accounts a ON a.account_id = t.account_id
    LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
    WHERE
        is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name))
        AND (p_include_pending OR NOT t.is_pending)
        AND (p_years IS NULL OR EXTRACT(YEAR FROM t.transaction_date)::INT = ANY(p_years))
        AND (p_months IS NULL OR EXTRACT(MONTH FROM t.transaction_date)::INT = ANY(p_months))

        AND (p_days IS NULL OR EXTRACT(DAY FROM t.transaction_date)::INT = ANY(p_days))
        AND (p_types IS NULL OR COALESCE(ovr.transaction_type, t.transaction_type) = ANY(p_types))
    GROUP BY TO_CHAR(t.transaction_date, 'Mon YYYY'),
             TO_CHAR(t.transaction_date, 'YYYY-MM')
    ORDER BY sort_key;
$$;


-- 4. P&L BREAKDOWN
-- Returns flat rows with all 5 hierarchy levels + month + amount.
-- Vendor renames and overrides applied here.
-- ============================================================
CREATE OR REPLACE FUNCTION get_pnl_breakdown(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL,
    p_types TEXT[] DEFAULT NULL,
    p_include_pending BOOLEAN DEFAULT FALSE,
    p_days INT[] DEFAULT NULL
)
RETURNS TABLE (
    account_name TEXT,
    transaction_type TEXT,
    category TEXT,
    notes TEXT,
    vendor TEXT,
    month_label TEXT,
    sort_key TEXT,
    amount NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    WITH resolved AS (
        SELECT
            a.account_name,
            COALESCE(ovr.transaction_type, t.transaction_type) AS transaction_type,
            COALESCE(ovr.category, t.category, 'Uncategorized') AS category,
            COALESCE(NULLIF(TRIM(COALESCE(ovr.notes, t.notes)), ''), 'No Notes') AS notes,
            CASE
                WHEN LOWER(COALESCE(ovr.vendor_name, t.vendor_name)) LIKE '%acme corp payroll%' THEN 'Acme Payroll'
                WHEN LOWER(COALESCE(ovr.vendor_name, t.vendor_name)) LIKE '%corner cafe%' THEN 'Corner Cafe'
                WHEN LOWER(COALESCE(ovr.vendor_name, t.vendor_name)) LIKE '%side job payroll%' THEN 'Side Job Payroll'
                WHEN COALESCE(ovr.vendor_name, t.vendor_name) IS NULL OR COALESCE(ovr.vendor_name, t.vendor_name) = '' THEN 'Unknown'
                ELSE COALESCE(ovr.vendor_name, t.vendor_name)
            END AS vendor,
            t.transaction_date,
            t.amount
        FROM fct_transactions t
        JOIN dim_accounts a ON a.account_id = t.account_id
        LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
        WHERE
            is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name))
            AND (p_include_pending OR NOT t.is_pending)
            AND (p_years IS NULL OR EXTRACT(YEAR FROM t.transaction_date)::INT = ANY(p_years))
            AND (p_months IS NULL OR EXTRACT(MONTH FROM t.transaction_date)::INT = ANY(p_months))

            AND (p_days IS NULL OR EXTRACT(DAY FROM t.transaction_date)::INT = ANY(p_days))
            AND (p_types IS NULL OR COALESCE(ovr.transaction_type, t.transaction_type) = ANY(p_types))
    )
    SELECT
        r.account_name,
        r.transaction_type,
        r.category,
        r.notes,
        r.vendor,
        TO_CHAR(r.transaction_date, 'Mon YYYY') AS month_label,
        TO_CHAR(r.transaction_date, 'YYYY-MM') AS sort_key,
        SUM(r.amount) AS amount
    FROM resolved r
    GROUP BY r.account_name, r.transaction_type, r.category, r.notes, r.vendor,
             TO_CHAR(r.transaction_date, 'Mon YYYY'),
             TO_CHAR(r.transaction_date, 'YYYY-MM')
    ORDER BY r.account_name, r.transaction_type, r.category, r.notes, r.vendor, sort_key;
$$;


-- 5. FILTERED TRANSACTIONS
-- Returns the transaction list with overrides applied.
-- Now includes transaction_id and loan_id for inline editing.
-- ============================================================

CREATE OR REPLACE FUNCTION get_filtered_transactions(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL,
    p_types TEXT[] DEFAULT NULL,
    p_include_pending BOOLEAN DEFAULT FALSE,
    p_days INT[] DEFAULT NULL
)
RETURNS TABLE (
    transaction_id INT,
    transaction_date DATE,
    account_name TEXT,
    transaction_type TEXT,
    vendor_name TEXT,
    amount NUMERIC,
    category TEXT,
    check_number TEXT,
    notes TEXT,
    loan_id INT,
    loan_name TEXT,
    running_balance NUMERIC,
    pnl_override BOOLEAN,
    pnl_flag BOOLEAN,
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
        t.check_number,
        COALESCE(ovr.notes, t.notes) AS notes,
        t.loan_id,
        l.loan_name,
        NULL::NUMERIC AS running_balance,
        ovr.pnl_override,
        is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name)) AS pnl_flag,
        t.is_pending
    FROM fct_transactions t
    JOIN dim_accounts a ON a.account_id = t.account_id
    LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
    LEFT JOIN dim_loans l ON l.loan_id = t.loan_id
    WHERE
        (p_include_pending OR NOT t.is_pending)
        AND (p_years IS NULL OR EXTRACT(YEAR FROM t.transaction_date)::INT = ANY(p_years))
        AND (p_months IS NULL OR EXTRACT(MONTH FROM t.transaction_date)::INT = ANY(p_months))

        AND (p_days IS NULL OR EXTRACT(DAY FROM t.transaction_date)::INT = ANY(p_days))
        AND (p_types IS NULL OR COALESCE(ovr.transaction_type, t.transaction_type) = ANY(p_types))
    ORDER BY t.transaction_date DESC, a.account_name;
$$;


-- 6. AVAILABLE FILTERS
-- Returns the distinct years, months, types, categories, and notes in the data.
-- Uses coalesced type so overrides are reflected in filter options.
-- ============================================================

CREATE OR REPLACE FUNCTION get_available_filters(
    p_include_pending BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
    available_years INT[],
    available_months INT[],
    available_types TEXT[],
    available_categories TEXT[],
    available_notes TEXT[]
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        (SELECT ARRAY_AGG(DISTINCT EXTRACT(YEAR FROM t.transaction_date)::INT ORDER BY EXTRACT(YEAR FROM t.transaction_date)::INT DESC)
         FROM fct_transactions t
         WHERE (p_include_pending OR NOT t.is_pending)) AS available_years,
        (SELECT ARRAY_AGG(DISTINCT EXTRACT(MONTH FROM t.transaction_date)::INT ORDER BY EXTRACT(MONTH FROM t.transaction_date)::INT)
         FROM fct_transactions t
         WHERE (p_include_pending OR NOT t.is_pending)) AS available_months,
        (SELECT ARRAY_AGG(DISTINCT COALESCE(ovr.transaction_type, t.transaction_type) ORDER BY COALESCE(ovr.transaction_type, t.transaction_type))
         FROM fct_transactions t
         LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
         WHERE (p_include_pending OR NOT t.is_pending)) AS available_types,
        (SELECT ARRAY_AGG(DISTINCT COALESCE(ovr.category, t.category) ORDER BY COALESCE(ovr.category, t.category))
         FROM fct_transactions t
         LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
         WHERE COALESCE(ovr.category, t.category) IS NOT NULL
           AND (p_include_pending OR NOT t.is_pending)) AS available_categories,
        (SELECT ARRAY_AGG(DISTINCT COALESCE(ovr.notes, t.notes) ORDER BY COALESCE(ovr.notes, t.notes))
         FROM fct_transactions t
         LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
         WHERE NULLIF(TRIM(COALESCE(ovr.notes, t.notes)), '') IS NOT NULL
           AND (p_include_pending OR NOT t.is_pending)) AS available_notes;
$$;


-- 7. INVESTMENT PERFORMANCE
-- Returns current balance, MoM, YoY and YTD for each investment account.
-- YTD compares the latest snapshot to the earliest snapshot in the same
-- calendar year (so a year whose data starts in July is July-to-date).
-- ============================================================
CREATE OR REPLACE FUNCTION get_investment_performance()
RETURNS TABLE (
    account_name TEXT,
    account_id INT,
    current_balance NUMERIC,
    mom_dollar NUMERIC,
    mom_pct NUMERIC,
    yoy_dollar NUMERIC,
    yoy_pct NUMERIC,
    ytd_dollar NUMERIC,
    ytd_pct NUMERIC,
    ytd_start_date DATE
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    WITH balances AS (
        SELECT
            a.account_name,
            a.account_id AS account_id,
            sb.balance,
            sb.recorded_date,
            LAG(sb.balance) OVER (
                PARTITION BY sb.account_id ORDER BY sb.recorded_date
            ) AS prev_balance,
            EXTRACT(MONTH FROM sb.recorded_date)::INT AS month_num,
            EXTRACT(YEAR FROM sb.recorded_date)::INT AS year_num
        FROM dim_starting_balances sb
        JOIN dim_accounts a ON a.account_id = sb.account_id
        WHERE a.account_name IN ('Northfield', 'Lakeside', 'Retirement')
    ),
    latest AS (
        SELECT DISTINCT ON (account_id)
            account_name,
            account_id,
            balance AS current_balance,
            balance - prev_balance AS mom_dollar,
            CASE WHEN prev_balance != 0
                THEN ROUND((balance - prev_balance) / prev_balance * 100, 2)
            END AS mom_pct,
            month_num,
            year_num,
            recorded_date
        FROM balances
        ORDER BY account_id, recorded_date DESC
    ),
    yoy AS (
        SELECT
            b.account_id,
            b.balance AS year_ago_balance
        FROM balances b
        JOIN latest l ON b.account_id = l.account_id
            AND b.month_num = l.month_num
            AND b.year_num = l.year_num - 1
    ),
    ytd AS (
        SELECT DISTINCT ON (b.account_id)
            b.account_id,
            b.balance AS year_start_balance,
            b.recorded_date AS year_start_date,
            b.recorded_date < l.recorded_date AS has_period
        FROM balances b
        JOIN latest l ON b.account_id = l.account_id
            AND b.year_num = l.year_num
        ORDER BY b.account_id, b.recorded_date ASC
    )
    SELECT
        l.account_name,
        l.account_id,
        l.current_balance,
        l.mom_dollar,
        l.mom_pct,
        l.current_balance - y.year_ago_balance AS yoy_dollar,
        CASE WHEN y.year_ago_balance != 0
            THEN ROUND((l.current_balance - y.year_ago_balance) / y.year_ago_balance * 100, 2)
        END AS yoy_pct,
        CASE WHEN t.has_period
            THEN l.current_balance - t.year_start_balance
        END AS ytd_dollar,
        CASE WHEN t.has_period AND t.year_start_balance != 0
            THEN ROUND((l.current_balance - t.year_start_balance) / t.year_start_balance * 100, 2)
        END AS ytd_pct,
        t.year_start_date AS ytd_start_date
    FROM latest l
    LEFT JOIN yoy y ON l.account_id = y.account_id
    LEFT JOIN ytd t ON l.account_id = t.account_id
    ORDER BY l.account_name;
$$;


-- 8. INVESTMENT CHART DATA (MONTHLY)
-- ============================================================
CREATE OR REPLACE FUNCTION get_investment_chart_monthly(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL
)
RETURNS TABLE (
    account_name TEXT,
    month_label TEXT,
    recorded_date DATE,
    balance NUMERIC,
    mom_pct NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        a.account_name,
        TO_CHAR(sb.recorded_date, 'Mon YYYY') AS month_label,
        sb.recorded_date,
        sb.balance,
        ROUND(
            (sb.balance - LAG(sb.balance) OVER (
                PARTITION BY sb.account_id ORDER BY sb.recorded_date
            )) / NULLIF(LAG(sb.balance) OVER (
                PARTITION BY sb.account_id ORDER BY sb.recorded_date
            ), 0) * 100, 2
        ) AS mom_pct
    FROM dim_starting_balances sb
    JOIN dim_accounts a ON a.account_id = sb.account_id
    WHERE a.account_name IN ('Northfield', 'Lakeside', 'Retirement')
        AND (p_years IS NULL OR EXTRACT(YEAR FROM sb.recorded_date)::INT = ANY(p_years))
        AND (p_months IS NULL OR EXTRACT(MONTH FROM sb.recorded_date)::INT = ANY(p_months))
    ORDER BY a.account_name, sb.recorded_date;
$$;


-- 9. INVESTMENT CHART DATA (YEARLY)
-- ============================================================
CREATE OR REPLACE FUNCTION get_investment_chart_yearly()
RETURNS TABLE (
    account_name TEXT,
    year_label INT,
    balance NUMERIC,
    yoy_pct NUMERIC
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT
        a.account_name,
        EXTRACT(YEAR FROM sb.recorded_date)::INT AS year_label,
        sb.balance,
        ROUND(
            (sb.balance - LAG(sb.balance) OVER (
                PARTITION BY sb.account_id ORDER BY EXTRACT(YEAR FROM sb.recorded_date)
            )) / NULLIF(LAG(sb.balance) OVER (
                PARTITION BY sb.account_id ORDER BY EXTRACT(YEAR FROM sb.recorded_date)
            ), 0) * 100, 2
        ) AS yoy_pct
    FROM (
        SELECT DISTINCT ON (sb.account_id, EXTRACT(YEAR FROM sb.recorded_date))
            sb.account_id, sb.balance, sb.recorded_date
        FROM dim_starting_balances sb
        JOIN dim_accounts a ON a.account_id = sb.account_id
        WHERE a.account_name IN ('Northfield', 'Lakeside', 'Retirement')
        ORDER BY sb.account_id, EXTRACT(YEAR FROM sb.recorded_date),
                 sb.recorded_date DESC
    ) sb
    JOIN dim_accounts a ON a.account_id = sb.account_id
    ORDER BY a.account_name, year_label;
$$;


-- 10. INVESTMENT RETURNS (MONTHLY)
-- One row per account per month between two consecutive balance snapshots
-- (period_start = a snapshot, period_end = the next one). Separates the
-- balance change into money moved in/out and investment return:
--   net_flow         = contributions - withdrawals (external flows only)
--   investment_gain  = end_balance - start_balance - net_flow
--   weighted_flow    = sum of each flow x (days left in the period / days in
--                      the period), the Modified Dietz weighting
--   return_pct       = investment_gain / (start_balance + weighted_flow) x 100
-- Chain-link return_pct across months for a time-weighted return:
--   (EXP(SUM(LN(1 + return_pct / 100))) - 1) x 100
-- Dividends, interest and fees are already inside investment_gain; they are
-- reported separately for insight only (fees as a positive cost).
--
-- flows_tracked is false for an account with no investment activity and no
-- contribution schedule at all. Its deposits are unknown, so investment_gain
-- and return_pct are NULL instead of counting deposits as growth.
--
-- period_month is the month the period covers: the month of the day before
-- period_end (Jul 1 -> Aug 1 is July; Dec 31 -> Jan 31 is January), so it is
-- right whether snapshots are taken on the 1st or at month end. month_label
-- and the Year/Month filters use it. Needs
-- get_investment_activity() from sql/03_investments.sql.
-- p_user_id: leave NULL in the app (RLS scopes it); pass it from the SQL
-- editor or the Supabase MCP.
-- ============================================================
CREATE OR REPLACE FUNCTION get_investment_returns_monthly(
    p_years INT[] DEFAULT NULL,
    p_months INT[] DEFAULT NULL,
    p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
    account_id INT,
    account_name TEXT,
    period_start DATE,
    period_end DATE,
    period_month DATE,
    month_label TEXT,
    start_balance NUMERIC,
    end_balance NUMERIC,
    contributions NUMERIC,
    withdrawals NUMERIC,
    net_flow NUMERIC,
    weighted_flow NUMERIC,
    dividends NUMERIC,
    interest NUMERIC,
    fees NUMERIC,
    investment_gain NUMERIC,
    return_pct NUMERIC,
    flows_tracked BOOLEAN
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    WITH snaps AS (
        SELECT
            sb.account_id,
            a.account_name,
            sb.recorded_date AS period_start,
            sb.balance AS start_balance,
            LEAD(sb.recorded_date) OVER w AS period_end,
            LEAD(sb.balance) OVER w AS end_balance
        FROM dim_starting_balances sb
        JOIN dim_accounts a ON a.account_id = sb.account_id
        WHERE a.account_name IN ('Northfield', 'Lakeside', 'Retirement')
          AND (p_user_id IS NULL OR sb.user_id = p_user_id)
        WINDOW w AS (PARTITION BY sb.account_id ORDER BY sb.recorded_date)
    ),
    activity AS (
        SELECT * FROM get_investment_activity(p_user_id)
    ),
    tracked AS (
        SELECT DISTINCT account_id FROM activity
        UNION
        SELECT account_id FROM dim_investment_contribution_schedule
        WHERE p_user_id IS NULL OR user_id = p_user_id
    ),
    periods AS (
        SELECT
            s.*,
            (s.period_end - s.period_start)::NUMERIC AS days,
            COALESCE(SUM(act.amount) FILTER (WHERE act.is_external_flow AND act.amount > 0), 0) AS contributions,
            COALESCE(-SUM(act.amount) FILTER (WHERE act.is_external_flow AND act.amount < 0), 0) AS withdrawals,
            COALESCE(SUM(act.amount) FILTER (WHERE act.is_external_flow), 0) AS net_flow,
            COALESCE(SUM(act.amount * (s.period_end - act.activity_date) / NULLIF(s.period_end - s.period_start, 0))
                     FILTER (WHERE act.is_external_flow), 0) AS weighted_flow,
            COALESCE(SUM(act.amount) FILTER (WHERE act.flow_class = 'dividend'), 0) AS dividends,
            COALESCE(SUM(act.amount) FILTER (WHERE act.flow_class = 'interest'), 0) AS interest,
            COALESCE(-SUM(act.amount) FILTER (WHERE act.flow_class = 'fee'), 0) AS fees
        FROM snaps s
        LEFT JOIN activity act
            ON act.account_id = s.account_id
           AND act.activity_date >= s.period_start
           AND act.activity_date < s.period_end
        WHERE s.period_end IS NOT NULL
        GROUP BY s.account_id, s.account_name, s.period_start, s.start_balance, s.period_end, s.end_balance
    )
    SELECT
        p.account_id,
        p.account_name,
        p.period_start,
        p.period_end,
        DATE_TRUNC('month', p.period_end - 1)::DATE AS period_month,
        TO_CHAR(p.period_end - 1, 'Mon YYYY') AS month_label,
        p.start_balance,
        p.end_balance,
        p.contributions,
        p.withdrawals,
        p.net_flow,
        ROUND(p.weighted_flow, 2) AS weighted_flow,
        p.dividends,
        p.interest,
        p.fees,
        CASE WHEN t.account_id IS NOT NULL
            THEN p.end_balance - p.start_balance - p.net_flow
        END AS investment_gain,
        CASE WHEN t.account_id IS NOT NULL AND p.start_balance + p.weighted_flow > 0
            THEN ROUND((p.end_balance - p.start_balance - p.net_flow)
                       / (p.start_balance + p.weighted_flow) * 100, 4)
        END AS return_pct,
        t.account_id IS NOT NULL AS flows_tracked
    FROM periods p
    LEFT JOIN tracked t ON t.account_id = p.account_id
    WHERE (p_years IS NULL OR EXTRACT(YEAR FROM p.period_end - 1)::INT = ANY(p_years))
      AND (p_months IS NULL OR EXTRACT(MONTH FROM p.period_end - 1)::INT = ANY(p_months))
    ORDER BY p.account_name, p.period_start;
$$;

COMMIT;
