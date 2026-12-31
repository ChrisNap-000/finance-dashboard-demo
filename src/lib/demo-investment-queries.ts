import type { InvestmentPerformanceRow, InvestmentChartRow, InvestmentYearlyRow } from "@/lib/queries/investments";
import {
  buildMonthlyReturns,
  expandSchedules,
  type BalanceSnapshot,
  type ContributionSchedule,
  type FlowClass,
  type InvestmentActivityRow,
  type InvestmentReturnRow,
} from "@/lib/investment-returns";
import type { HoldingFlowRow, HoldingSnapshotRow } from "@/lib/investment-holdings";

interface DemoBalance {
  account_id: number;
  balance: number;
  recorded_date: string;
}

interface DemoAccount {
  id: number;
  account_name: string;
}

let accountsCache: DemoAccount[] | null = null;
let balancesCache: DemoBalance[] | null = null;

async function loadAccounts(): Promise<DemoAccount[]> {
  if (accountsCache) return accountsCache;
  const res = await fetch("/data/demo_accounts.json");
  accountsCache = await res.json();
  return accountsCache!;
}

async function loadBalances(): Promise<DemoBalance[]> {
  if (balancesCache) return balancesCache;
  const res = await fetch("/data/demo_starting_balances.json");
  balancesCache = await res.json();
  return balancesCache!;
}

const INVESTMENT_IDS = [5, 6, 7];

export async function loadDemoInvestmentPerformance(): Promise<InvestmentPerformanceRow[]> {
  const [accounts, balances] = await Promise.all([loadAccounts(), loadBalances()]);
  const accountMap = new Map(accounts.map((a) => [a.id, a.account_name]));

  const result: InvestmentPerformanceRow[] = [];

  for (const accId of INVESTMENT_IDS) {
    const rows = balances
      .filter((b) => b.account_id === accId)
      .sort((a, b) => a.recorded_date.localeCompare(b.recorded_date));

    if (rows.length === 0) continue;

    const latest = rows[rows.length - 1];
    const prev = rows.length > 1 ? rows[rows.length - 2] : null;

    const mom_dollar = prev ? latest.balance - prev.balance : null;
    const mom_pct = prev && prev.balance !== 0
      ? Math.round((mom_dollar! / prev.balance) * 10000) / 100
      : null;

    const latestDate = new Date(latest.recorded_date + "T00:00:00");
    const yoyRow = rows.find((r) => {
      const d = new Date(r.recorded_date + "T00:00:00");
      return d.getFullYear() === latestDate.getFullYear() - 1 &&
        d.getMonth() === latestDate.getMonth();
    });
    const yoy_dollar = yoyRow ? latest.balance - yoyRow.balance : null;
    const yoy_pct = yoyRow && yoyRow.balance !== 0
      ? Math.round((yoy_dollar! / yoyRow.balance) * 10000) / 100
      : null;

    // YTD: earliest snapshot in the latest snapshot's year to the latest snapshot
    const yearStart = rows.find((r) =>
      r.recorded_date.startsWith(String(latestDate.getFullYear()))
    )!;
    const hasPeriod = yearStart.recorded_date < latest.recorded_date;
    const ytd_dollar = hasPeriod ? latest.balance - yearStart.balance : null;
    const ytd_pct = hasPeriod && yearStart.balance !== 0
      ? Math.round((ytd_dollar! / yearStart.balance) * 10000) / 100
      : null;

    result.push({
      account_name: accountMap.get(accId) ?? "Unknown",
      account_id: accId,
      current_balance: latest.balance,
      mom_dollar,
      mom_pct,
      yoy_dollar,
      yoy_pct,
      ytd_dollar,
      ytd_pct,
      ytd_start_date: yearStart.recorded_date,
    });
  }

  return result;
}

export async function loadDemoInvestmentChartMonthly(
  years: number[] | null,
  months: number[] | null
): Promise<InvestmentChartRow[]> {
  const [accounts, balances] = await Promise.all([loadAccounts(), loadBalances()]);
  const accountMap = new Map(accounts.map((a) => [a.id, a.account_name]));

  const result: InvestmentChartRow[] = [];

  for (const accId of INVESTMENT_IDS) {
    const rows = balances
      .filter((b) => {
        if (b.account_id !== accId) return false;
        const d = new Date(b.recorded_date + "T00:00:00");
        if (years && years.length > 0 && !years.includes(d.getFullYear())) return false;
        if (months && months.length > 0 && !months.includes(d.getMonth() + 1)) return false;
        return true;
      })
      .sort((a, b) => a.recorded_date.localeCompare(b.recorded_date));

    for (let i = 0; i < rows.length; i++) {
      const prev = i > 0 ? rows[i - 1] : null;
      const mom_pct = prev && prev.balance !== 0
        ? Math.round(((rows[i].balance - prev.balance) / prev.balance) * 10000) / 100
        : null;

      const d = new Date(rows[i].recorded_date + "T00:00:00");
      result.push({
        account_name: accountMap.get(accId) ?? "Unknown",
        month_label: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        recorded_date: rows[i].recorded_date,
        balance: rows[i].balance,
        mom_pct,
      });
    }
  }

  return result;
}

export async function loadDemoInvestmentChartYearly(): Promise<InvestmentYearlyRow[]> {
  const [accounts, balances] = await Promise.all([loadAccounts(), loadBalances()]);
  const accountMap = new Map(accounts.map((a) => [a.id, a.account_name]));

  const result: InvestmentYearlyRow[] = [];

  for (const accId of INVESTMENT_IDS) {
    const rows = balances
      .filter((b) => b.account_id === accId)
      .sort((a, b) => a.recorded_date.localeCompare(b.recorded_date));

    const byYear = new Map<number, DemoBalance>();
    for (const r of rows) {
      const year = new Date(r.recorded_date + "T00:00:00").getFullYear();
      byYear.set(year, r);
    }

    const years = [...byYear.keys()].sort();
    for (let i = 0; i < years.length; i++) {
      const curr = byYear.get(years[i])!;
      const prev = i > 0 ? byYear.get(years[i - 1]) : null;
      const yoy_pct = prev && prev.balance !== 0
        ? Math.round(((curr.balance - prev.balance) / prev.balance) * 10000) / 100
        : null;

      result.push({
        account_name: accountMap.get(accId) ?? "Unknown",
        year_label: years[i],
        balance: curr.balance,
        yoy_pct,
      });
    }
  }

  return result;
}

// ---------- investment returns (demo) ----------
// Mirrors get_investment_activity / get_investment_returns_monthly using the
// helpers in lib/investment-returns.ts.

interface DemoInvestmentTransaction {
  investment_transaction_id: number;
  account_id: number;
  transaction_date: string;
  amount: number;
  flow_class: FlowClass;
  name: string;
  ticker: string | null;
  source: "plaid" | "manual";
}

let investmentTxnCache: DemoInvestmentTransaction[] | null = null;
let scheduleCache: ContributionSchedule[] | null = null;

async function loadInvestmentTransactions(): Promise<DemoInvestmentTransaction[]> {
  if (investmentTxnCache) return investmentTxnCache;
  const res = await fetch("/data/demo_investment_transactions.json");
  investmentTxnCache = await res.json();
  return investmentTxnCache!;
}

export async function loadDemoContributionSchedules(): Promise<ContributionSchedule[]> {
  if (scheduleCache) return scheduleCache;
  const res = await fetch("/data/demo_contribution_schedule.json");
  scheduleCache = await res.json();
  return scheduleCache!;
}

// Distinct paycheck dates per vendor, from the demo bank transactions.
async function loadDemoPayrollDates(): Promise<Map<string, string[]>> {
  const res = await fetch("/data/demo_transactions.json");
  const txns: { transaction_date: string; vendor_name: string | null; amount: number }[] = await res.json();
  const byVendor = new Map<string, Set<string>>();
  for (const t of txns) {
    if (!t.vendor_name || t.amount <= 0) continue;
    const set = byVendor.get(t.vendor_name) ?? new Set<string>();
    set.add(t.transaction_date);
    byVendor.set(t.vendor_name, set);
  }
  return new Map([...byVendor].map(([v, set]) => [v, [...set].sort()]));
}

// Demo data stops at a fixed month, so "today" is the last snapshot date.
async function demoToday(): Promise<string> {
  const balances = await loadBalances();
  return balances
    .filter((b) => INVESTMENT_IDS.includes(b.account_id))
    .reduce((m, b) => (b.recorded_date > m ? b.recorded_date : m), "");
}

export async function loadDemoInvestmentActivity(): Promise<InvestmentActivityRow[]> {
  const [accounts, txns, schedules, today, payrollDates] = await Promise.all([
    loadAccounts(),
    loadInvestmentTransactions(),
    loadDemoContributionSchedules(),
    demoToday(),
    loadDemoPayrollDates(),
  ]);
  const names = new Map(accounts.map((a) => [a.id, a.account_name]));

  const fromTxns: InvestmentActivityRow[] = txns.map((t) => ({
    activity_id: `txn-${t.investment_transaction_id}`,
    account_id: t.account_id,
    account_name: names.get(t.account_id) ?? "Unknown",
    activity_date: t.transaction_date,
    amount: t.amount,
    flow_class: t.flow_class,
    is_external_flow: t.flow_class === "contribution" || t.flow_class === "withdrawal",
    source: t.source,
    description: t.name,
    ticker: t.ticker,
  }));

  return [...fromTxns, ...expandSchedules(schedules, names, today, payrollDates)].sort(
    (a, b) => a.activity_date.localeCompare(b.activity_date) || a.activity_id.localeCompare(b.activity_id)
  );
}

export async function loadDemoInvestmentReturnsMonthly(): Promise<InvestmentReturnRow[]> {
  const [accounts, balances, activity, schedules] = await Promise.all([
    loadAccounts(),
    loadBalances(),
    loadDemoInvestmentActivity(),
    loadDemoContributionSchedules(),
  ]);
  const names = new Map(accounts.map((a) => [a.id, a.account_name]));
  const snapshots: BalanceSnapshot[] = balances
    .filter((b) => INVESTMENT_IDS.includes(b.account_id))
    .map((b) => ({
      account_id: b.account_id,
      account_name: names.get(b.account_id) ?? "Unknown",
      recorded_date: b.recorded_date,
      balance: b.balance,
    }));
  const tracked = new Set([
    ...activity.map((a) => a.account_id),
    ...schedules.map((s) => s.account_id),
  ]);
  return buildMonthlyReturns(snapshots, activity, tracked);
}

// ---------- holdings (per security) ----------

interface DemoHoldings {
  snapshots: HoldingSnapshotRow[];
  flows: HoldingFlowRow[];
}

let holdingsCache: DemoHoldings | null = null;

async function loadHoldingsFile(): Promise<DemoHoldings> {
  if (holdingsCache) return holdingsCache;
  const res = await fetch("/data/demo_investment_holdings.json");
  holdingsCache = await res.json();
  return holdingsCache!;
}

export async function loadDemoInvestmentHoldings(): Promise<HoldingSnapshotRow[]> {
  return (await loadHoldingsFile()).snapshots;
}

export async function loadDemoInvestmentHoldingFlows(): Promise<HoldingFlowRow[]> {
  return (await loadHoldingsFile()).flows;
}
