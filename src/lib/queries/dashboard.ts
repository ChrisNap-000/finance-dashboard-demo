import type { SupabaseClient } from "@supabase/supabase-js";

export interface DashboardFilters {
  years: number[];
  months: number[];
  // Day of month. Empty means every day, like the other filters.
  days: number[];
  transactionTypes: string[];
}

export type AccountBalances = Record<string, number>;

export async function fetchAccountBalances(
  supabase: SupabaseClient,
  includePending: boolean
): Promise<AccountBalances> {
  const { data, error } = await supabase.rpc("get_account_balances", {
    p_include_pending: includePending,
  });
  if (error) throw error;
  const result: AccountBalances = {};
  for (const row of data ?? []) {
    result[row.account_name as string] = Number(row.current_balance);
  }
  return result;
}

function toParam<T>(arr: T[]): T[] | null {
  return arr.length > 0 ? arr : null;
}

export interface KpiData {
  income: number;
  spending: number;
  net_cash_flow: number;
}

export async function fetchDashboardKpis(
  supabase: SupabaseClient,
  filters: DashboardFilters,
  includePending: boolean
): Promise<KpiData> {
  const { data, error } = await supabase.rpc("get_dashboard_kpis", {
    p_years: toParam(filters.years),
    p_months: toParam(filters.months),
    p_days: toParam(filters.days),
    p_types: toParam(filters.transactionTypes),
    p_include_pending: includePending,
  });
  if (error) throw error;
  const row = data?.[0] ?? { income: 0, spending: 0, net_cash_flow: 0 };
  return {
    income: Number(row.income),
    spending: Number(row.spending),
    net_cash_flow: Number(row.net_cash_flow),
  };
}

export interface MonthlyCashflowRow {
  month_label: string;
  sort_key: string;
  net: number;
}

export async function fetchMonthlyCashflow(
  supabase: SupabaseClient,
  filters: DashboardFilters,
  includePending: boolean
): Promise<MonthlyCashflowRow[]> {
  const { data, error } = await supabase.rpc("get_monthly_cashflow", {
    p_years: toParam(filters.years),
    p_months: toParam(filters.months),
    p_days: toParam(filters.days),
    p_types: toParam(filters.transactionTypes),
    p_include_pending: includePending,
  });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    month_label: r.month_label as string,
    sort_key: r.sort_key as string,
    net: Number(r.net),
  }));
}

export interface PnlRow {
  account_name: string;
  transaction_type: string;
  category: string;
  notes: string;
  vendor: string;
  month_label: string;
  sort_key: string;
  amount: number;
}

export async function fetchPnlBreakdown(
  supabase: SupabaseClient,
  filters: DashboardFilters,
  includePending: boolean
): Promise<PnlRow[]> {
  const { data, error } = await supabase.rpc("get_pnl_breakdown", {
    p_years: toParam(filters.years),
    p_months: toParam(filters.months),
    p_days: toParam(filters.days),
    p_types: toParam(filters.transactionTypes),
    p_include_pending: includePending,
  });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_name: r.account_name as string,
    transaction_type: r.transaction_type as string,
    category: r.category as string,
    // Fallback covers a database that hasn't picked up the notes column yet.
    notes: (r.notes as string | null) ?? "No Notes",
    vendor: r.vendor as string,
    month_label: r.month_label as string,
    sort_key: r.sort_key as string,
    amount: Number(r.amount),
  }));
}

export interface TransactionRow {
  transaction_id: number;
  transaction_date: string;
  account_name: string;
  transaction_type: string;
  vendor_name: string | null;
  amount: number;
  category: string | null;
  check_number: string | null;
  notes: string | null;
  loan_id: number | null;
  loan_name: string | null;
  running_balance: number | null;
  pnl_override: boolean | null;
  pnl_flag: boolean;
  is_pending: boolean;
}

/** Maps a get_filtered_transactions row. Shared with the recurring-charge query. */
export function toTransactionRow(r: Record<string, unknown>): TransactionRow {
  return {
    transaction_id: Number(r.transaction_id),
    transaction_date: r.transaction_date as string,
    account_name: r.account_name as string,
    transaction_type: r.transaction_type as string,
    vendor_name: (r.vendor_name as string) ?? null,
    amount: Number(r.amount),
    category: (r.category as string) ?? null,
    check_number: (r.check_number as string) ?? null,
    notes: (r.notes as string) ?? null,
    loan_id: r.loan_id != null ? Number(r.loan_id) : null,
    loan_name: (r.loan_name as string) ?? null,
    running_balance: r.running_balance != null ? Number(r.running_balance) : null,
    pnl_override: r.pnl_override as boolean | null,
    pnl_flag: r.pnl_flag as boolean,
    is_pending: Boolean(r.is_pending),
  };
}

export async function fetchFilteredTransactions(
  supabase: SupabaseClient,
  filters: DashboardFilters,
  includePending: boolean
): Promise<TransactionRow[]> {
  const { data, error } = await supabase.rpc("get_filtered_transactions", {
    p_years: toParam(filters.years),
    p_months: toParam(filters.months),
    p_days: toParam(filters.days),
    p_types: toParam(filters.transactionTypes),
    p_include_pending: includePending,
  });
  if (error) throw error;
  return (data ?? []).map(toTransactionRow);
}

export interface AvailableFilters {
  years: number[];
  months: number[];
  types: string[];
  categories: string[];
  notes: string[];
}

export async function fetchAvailableFilters(
  supabase: SupabaseClient,
  includePending: boolean
): Promise<AvailableFilters> {
  const { data, error } = await supabase.rpc("get_available_filters", {
    p_include_pending: includePending,
  });
  if (error) throw error;
  const row = data?.[0] ?? {};
  return {
    years: (row.available_years as number[]) ?? [],
    months: (row.available_months as number[]) ?? [],
    types: (row.available_types as string[]) ?? [],
    categories: (row.available_categories as string[]) ?? [],
    notes: (row.available_notes as string[]) ?? [],
  };
}
