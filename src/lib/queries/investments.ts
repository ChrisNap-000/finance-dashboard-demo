import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  InvestmentReturnRow,
  InvestmentActivityRow,
  ContributionSchedule,
  ContributionFrequency,
  FlowClass,
} from "@/lib/investment-returns";
import type { HoldingFlowRow, HoldingSnapshotRow } from "@/lib/investment-holdings";

export interface InvestmentPerformanceRow {
  account_name: string;
  account_id: number;
  current_balance: number;
  mom_dollar: number | null;
  mom_pct: number | null;
  yoy_dollar: number | null;
  yoy_pct: number | null;
  ytd_dollar: number | null;
  ytd_pct: number | null;
  /** Earliest snapshot date in the latest snapshot's year (YYYY-MM-DD). */
  ytd_start_date: string | null;
}

export async function fetchInvestmentPerformance(
  supabase: SupabaseClient
): Promise<InvestmentPerformanceRow[]> {
  const { data, error } = await supabase.rpc("get_investment_performance");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_name: r.account_name as string,
    account_id: Number(r.account_id),
    current_balance: Number(r.current_balance),
    mom_dollar: r.mom_dollar != null ? Number(r.mom_dollar) : null,
    mom_pct: r.mom_pct != null ? Number(r.mom_pct) : null,
    yoy_dollar: r.yoy_dollar != null ? Number(r.yoy_dollar) : null,
    yoy_pct: r.yoy_pct != null ? Number(r.yoy_pct) : null,
    ytd_dollar: r.ytd_dollar != null ? Number(r.ytd_dollar) : null,
    ytd_pct: r.ytd_pct != null ? Number(r.ytd_pct) : null,
    ytd_start_date: (r.ytd_start_date as string | null) ?? null,
  }));
}

export interface InvestmentChartRow {
  account_name: string;
  month_label: string;
  recorded_date: string;
  balance: number;
  mom_pct: number | null;
}

export async function fetchInvestmentChartMonthly(
  supabase: SupabaseClient,
  years: number[] | null,
  months: number[] | null
): Promise<InvestmentChartRow[]> {
  const { data, error } = await supabase.rpc("get_investment_chart_monthly", {
    p_years: years && years.length > 0 ? years : null,
    p_months: months && months.length > 0 ? months : null,
  });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_name: r.account_name as string,
    month_label: r.month_label as string,
    recorded_date: r.recorded_date as string,
    balance: Number(r.balance),
    mom_pct: r.mom_pct != null ? Number(r.mom_pct) : null,
  }));
}

export interface InvestmentYearlyRow {
  account_name: string;
  year_label: number;
  balance: number;
  yoy_pct: number | null;
}

export async function fetchInvestmentChartYearly(
  supabase: SupabaseClient
): Promise<InvestmentYearlyRow[]> {
  const { data, error } = await supabase.rpc("get_investment_chart_yearly");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_name: r.account_name as string,
    year_label: Number(r.year_label),
    balance: Number(r.balance),
    yoy_pct: r.yoy_pct != null ? Number(r.yoy_pct) : null,
  }));
}

// ---------- investment returns (deposits vs. market growth) ----------

const num = (v: unknown) => Number(v ?? 0);
const numOrNull = (v: unknown) => (v != null ? Number(v) : null);

// Every month for every investment account; the page filters client-side so
// the summary, table and charts share one fetch.
export async function fetchInvestmentReturnsMonthly(
  supabase: SupabaseClient
): Promise<InvestmentReturnRow[]> {
  const { data, error } = await supabase.rpc("get_investment_returns_monthly");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_id: Number(r.account_id),
    account_name: r.account_name as string,
    period_start: r.period_start as string,
    period_end: r.period_end as string,
    period_month: r.period_month as string,
    month_label: r.month_label as string,
    start_balance: num(r.start_balance),
    end_balance: num(r.end_balance),
    contributions: num(r.contributions),
    withdrawals: num(r.withdrawals),
    net_flow: num(r.net_flow),
    weighted_flow: num(r.weighted_flow),
    dividends: num(r.dividends),
    interest: num(r.interest),
    fees: num(r.fees),
    investment_gain: numOrNull(r.investment_gain),
    return_pct: numOrNull(r.return_pct),
    flows_tracked: Boolean(r.flows_tracked),
  }));
}

export async function fetchInvestmentActivity(
  supabase: SupabaseClient
): Promise<InvestmentActivityRow[]> {
  const { data, error } = await supabase.rpc("get_investment_activity");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    activity_id: r.activity_id as string,
    account_id: Number(r.account_id),
    account_name: r.account_name as string,
    activity_date: r.activity_date as string,
    amount: num(r.amount),
    flow_class: r.flow_class as FlowClass,
    is_external_flow: Boolean(r.is_external_flow),
    source: r.source as InvestmentActivityRow["source"],
    description: (r.description as string) ?? null,
    ticker: (r.ticker as string) ?? null,
  }));
}

export async function fetchContributionSchedules(
  supabase: SupabaseClient
): Promise<ContributionSchedule[]> {
  const { data, error } = await supabase
    .from("dim_investment_contribution_schedule")
    .select("schedule_id, account_id, amount, frequency, payroll_vendor, anchor_date, effective_date, notes")
    .order("account_id")
    .order("effective_date");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    schedule_id: Number(r.schedule_id),
    account_id: Number(r.account_id),
    amount: num(r.amount),
    frequency: r.frequency as ContributionFrequency,
    payroll_vendor: (r.payroll_vendor as string) ?? null,
    anchor_date: r.anchor_date as string,
    effective_date: r.effective_date as string,
    notes: (r.notes as string) ?? null,
  }));
}

export interface ContributionScheduleInput {
  account_id: number;
  amount: number;
  frequency: ContributionFrequency;
  /** Required when frequency = payroll */
  payroll_vendor?: string;
  effective_date: string;
  anchor_date?: string;
  notes?: string;
}

export async function upsertContributionSchedule(
  supabase: SupabaseClient,
  input: ContributionScheduleInput
): Promise<void> {
  const { error } = await supabase.rpc("upsert_contribution_schedule", {
    p_account_id: input.account_id,
    p_amount: input.amount,
    p_frequency: input.frequency,
    p_effective_date: input.effective_date,
    p_anchor_date: input.anchor_date ?? null,
    p_notes: input.notes ?? null,
    p_payroll_vendor: input.payroll_vendor ?? null,
  });
  if (error) throw error;
}

export async function deleteContributionSchedule(
  supabase: SupabaseClient,
  scheduleId: number
): Promise<void> {
  const { error } = await supabase
    .from("dim_investment_contribution_schedule")
    .delete()
    .eq("schedule_id", scheduleId);
  if (error) throw error;
}

export interface ManualInvestmentFlowInput {
  account_id: number;
  transaction_date: string;
  /** + = deposit, - = withdrawal */
  amount: number;
  notes?: string;
}

// One-off deposit or withdrawal the sync can't see (a rollover, an
// irregular contribution). Stored with source = 'manual'.
export async function insertManualInvestmentFlow(
  supabase: SupabaseClient,
  input: ManualInvestmentFlowInput
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase.from("fct_investment_transactions").insert({
    user_id: user.id,
    account_id: input.account_id,
    transaction_date: input.transaction_date,
    amount: input.amount,
    flow_class: input.amount >= 0 ? "contribution" : "withdrawal",
    name: input.amount >= 0 ? "Manual deposit" : "Manual withdrawal",
    source: "manual",
    notes: input.notes?.trim() || null,
  });
  if (error) throw error;
}

export async function deleteManualInvestmentFlow(
  supabase: SupabaseClient,
  investmentTransactionId: number
): Promise<void> {
  const { error } = await supabase
    .from("fct_investment_transactions")
    .delete()
    .eq("investment_transaction_id", investmentTransactionId)
    .eq("source", "manual");
  if (error) throw error;
}

// ---------- holdings (per security) ----------

export async function fetchInvestmentHoldings(
  supabase: SupabaseClient
): Promise<HoldingSnapshotRow[]> {
  const { data, error } = await supabase.rpc("get_investment_holdings");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_id: Number(r.account_id),
    account_name: r.account_name as string,
    security_id: r.security_id as string,
    ticker: (r.ticker as string) ?? null,
    security_name: (r.security_name as string) ?? null,
    security_type: (r.security_type as string) ?? null,
    is_cash_equivalent: Boolean(r.is_cash_equivalent),
    snapshot_date: r.snapshot_date as string,
    quantity: numOrNull(r.quantity),
    price: numOrNull(r.price),
    value: num(r.value),
    cost_basis: numOrNull(r.cost_basis),
  }));
}

export async function fetchInvestmentHoldingFlows(
  supabase: SupabaseClient
): Promise<HoldingFlowRow[]> {
  const { data, error } = await supabase.rpc("get_investment_holding_flows");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    account_id: Number(r.account_id),
    security_id: (r.security_id as string) ?? null,
    transaction_date: r.transaction_date as string,
    amount: num(r.amount),
    flow_class: r.flow_class as string,
  }));
}
