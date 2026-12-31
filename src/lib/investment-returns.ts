// Investment return math shared by the Investments page and demo mode.
// The live app gets monthly rows from get_investment_returns_monthly (SQL);
// demo mode builds the same rows with buildMonthlyReturns below, so both
// paths feed the same summary and chart helpers.
//
// Definitions:
//   net flow         contributions - withdrawals (money you moved in or out)
//   investment gain  end balance - start balance - net flow
//   monthly return   Modified Dietz: gain / (start balance + weighted flows),
//                    where each flow is weighted by the share of the month
//                    left after it lands
//   period return    time-weighted: chain-link the monthly returns

export type FlowClass =
  | "contribution"
  | "withdrawal"
  | "dividend"
  | "interest"
  | "fee"
  | "buy"
  | "sell"
  | "sweep"
  | "other";

export interface InvestmentReturnRow {
  account_id: number;
  account_name: string;
  /** Snapshot that opens the period, YYYY-MM-DD */
  period_start: string;
  /** Next snapshot, YYYY-MM-DD */
  period_end: string;
  /** First of the month the period covers (the day before period_end) */
  period_month: string;
  month_label: string;
  start_balance: number;
  end_balance: number;
  contributions: number;
  withdrawals: number;
  net_flow: number;
  weighted_flow: number;
  dividends: number;
  interest: number;
  /** Positive = cost */
  fees: number;
  /** null when the account's deposits aren't tracked */
  investment_gain: number | null;
  return_pct: number | null;
  flows_tracked: boolean;
}

export interface InvestmentActivityRow {
  activity_id: string;
  account_id: number;
  account_name: string;
  activity_date: string;
  /** + = cash into the account */
  amount: number;
  flow_class: FlowClass;
  is_external_flow: boolean;
  source: "plaid" | "manual" | "schedule";
  description: string | null;
  ticker: string | null;
}

// payroll = one contribution per paycheck date (see expandSchedules)
export type ContributionFrequency = "payroll" | "monthly" | "semimonthly" | "biweekly";

export interface ContributionSchedule {
  schedule_id: number;
  account_id: number;
  amount: number;
  frequency: ContributionFrequency;
  /** Vendor whose paychecks trigger a contribution (frequency = payroll) */
  payroll_vendor: string | null;
  anchor_date: string;
  effective_date: string;
  notes: string | null;
}

export type ReturnPeriod = "last" | "ytd" | "all";

export const RETURN_PERIOD_LABELS: Record<ReturnPeriod, string> = {
  last: "Last month",
  ytd: "YTD",
  all: "Since tracking",
};

// ---------- date helpers (UTC so day counts never shift with DST) ----------

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  // Clamp to the last day of the target month so a 31st anchor doesn't drift
  // (same result as Postgres date + interval 'n months').
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return fromUtc(target.getTime());
}

function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * 86_400_000);
}

/** First of the month a period covers: the month of the day before it ends. */
export function coveredMonth(periodEnd: string): string {
  return addDays(periodEnd, -1).slice(0, 8) + "01";
}

/** Snapshot label for chart points, e.g. "Aug 1 '26". */
export function snapshotLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const mon = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short" });
  return `${mon} ${d} '${String(y).slice(2)}`;
}

export function monthLabel(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// ---------- schedule expansion (mirrors get_investment_activity) ----------

/**
 * One dated contribution per scheduled payment up to `today`.
 * payrollDates: vendor -> distinct dates with a posted deposit from that
 * vendor. A paycheck split across checking and savings is one date, so it
 * makes one contribution.
 */
export function expandSchedules(
  schedules: ContributionSchedule[],
  accountNames: Map<number, string>,
  today: string,
  payrollDates: Map<string, string[]> = new Map()
): InvestmentActivityRow[] {
  const out: InvestmentActivityRow[] = [];
  const byAccount = new Map<number, ContributionSchedule[]>();
  for (const s of schedules) {
    const list = byAccount.get(s.account_id) ?? [];
    list.push(s);
    byAccount.set(s.account_id, list);
  }

  for (const list of byAccount.values()) {
    list.sort((a, b) => a.effective_date.localeCompare(b.effective_date));
    list.forEach((s, i) => {
      if (s.amount <= 0) return;
      const until = list[i + 1]?.effective_date ?? null;
      const dates: string[] = [];
      if (s.frequency === "payroll") {
        dates.push(...(payrollDates.get(s.payroll_vendor ?? "") ?? []).filter((d) => d <= today));
      } else if (s.frequency === "biweekly") {
        for (let d = s.anchor_date; d <= today; d = addDays(d, 14)) dates.push(d);
      } else {
        for (let n = 0; ; n++) {
          const d = addMonths(s.anchor_date, n);
          if (d > today) break;
          dates.push(d);
          if (s.frequency === "semimonthly") {
            const mid = addDays(d, 15);
            if (mid <= today) dates.push(mid);
          }
        }
      }
      for (const d of dates) {
        if (d < s.effective_date || (until && d >= until)) continue;
        out.push({
          activity_id: `sched-${s.schedule_id}-${d}`,
          account_id: s.account_id,
          account_name: accountNames.get(s.account_id) ?? "Unknown",
          activity_date: d,
          amount: s.amount,
          flow_class: "contribution",
          is_external_flow: true,
          source: "schedule",
          description:
            s.frequency === "payroll"
              ? `Payroll contribution (${s.payroll_vendor})`
              : `Recurring contribution (${s.frequency})`,
          ticker: null,
        });
      }
    });
  }

  return out.sort((a, b) => a.activity_date.localeCompare(b.activity_date));
}

// ---------- monthly rows (mirrors get_investment_returns_monthly) ----------

export interface BalanceSnapshot {
  account_id: number;
  account_name: string;
  recorded_date: string;
  balance: number;
}

export function buildMonthlyReturns(
  snapshots: BalanceSnapshot[],
  activity: InvestmentActivityRow[],
  trackedAccountIds: Set<number>
): InvestmentReturnRow[] {
  const rows: InvestmentReturnRow[] = [];
  const byAccount = new Map<number, BalanceSnapshot[]>();
  for (const s of snapshots) {
    const list = byAccount.get(s.account_id) ?? [];
    list.push(s);
    byAccount.set(s.account_id, list);
  }

  for (const [accountId, list] of byAccount) {
    list.sort((a, b) => a.recorded_date.localeCompare(b.recorded_date));
    const tracked = trackedAccountIds.has(accountId);
    const acctActivity = activity.filter((a) => a.account_id === accountId);

    for (let i = 0; i < list.length - 1; i++) {
      const start = list[i];
      const end = list[i + 1];
      const days = daysBetween(start.recorded_date, end.recorded_date);
      const inPeriod = acctActivity.filter(
        (a) => a.activity_date >= start.recorded_date && a.activity_date < end.recorded_date
      );
      const flows = inPeriod.filter((a) => a.is_external_flow);
      const sum = (xs: InvestmentActivityRow[]) => xs.reduce((t, a) => t + a.amount, 0);

      const contributions = sum(flows.filter((a) => a.amount > 0));
      const withdrawals = -sum(flows.filter((a) => a.amount < 0));
      const netFlow = sum(flows);
      const weighted = flows.reduce(
        (t, a) => t + (days > 0 ? (a.amount * daysBetween(a.activity_date, end.recorded_date)) / days : 0),
        0
      );
      const gain = end.balance - start.balance - netFlow;
      const denom = start.balance + weighted;

      rows.push({
        account_id: accountId,
        account_name: start.account_name,
        period_start: start.recorded_date,
        period_end: end.recorded_date,
        period_month: coveredMonth(end.recorded_date),
        month_label: monthLabel(coveredMonth(end.recorded_date)),
        start_balance: start.balance,
        end_balance: end.balance,
        contributions: round2(contributions),
        withdrawals: round2(withdrawals),
        net_flow: round2(netFlow),
        weighted_flow: round2(weighted),
        dividends: round2(sum(inPeriod.filter((a) => a.flow_class === "dividend"))),
        interest: round2(sum(inPeriod.filter((a) => a.flow_class === "interest"))),
        fees: round2(-sum(inPeriod.filter((a) => a.flow_class === "fee"))),
        investment_gain: tracked ? round2(gain) : null,
        return_pct: tracked && denom > 0 ? Math.round((gain / denom) * 1_000_000) / 10_000 : null,
        flows_tracked: tracked,
      });
    }
  }

  return rows.sort(
    (a, b) => a.account_name.localeCompare(b.account_name) || a.period_start.localeCompare(b.period_start)
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------- period selection and summaries ----------

/** Rows in the chosen period, measured from the latest period in `rows`. */
export function rowsForPeriod(rows: InvestmentReturnRow[], period: ReturnPeriod): InvestmentReturnRow[] {
  if (rows.length === 0 || period === "all") return rows;
  const latest = rows.reduce((m, r) => (r.period_month > m ? r.period_month : m), rows[0].period_month);
  if (period === "last") return rows.filter((r) => r.period_month === latest);
  const year = latest.slice(0, 4);
  return rows.filter((r) => r.period_month.startsWith(year));
}

export interface PeriodMonth {
  period_month: string;
  period_start: string;
  period_end: string;
  month_label: string;
  start_balance: number;
  end_balance: number;
  contributions: number;
  withdrawals: number;
  net_flow: number;
  /** Tracked accounts only */
  investment_gain: number | null;
  /** Combined Modified Dietz return of the tracked accounts, % */
  return_pct: number | null;
}

/**
 * Combine accounts month by month. Balances and flows of every account are
 * summed; gain and return use only accounts whose deposits are tracked, so an
 * untracked account's deposits are never counted as growth.
 */
export function combineByMonth(rows: InvestmentReturnRow[]): PeriodMonth[] {
  const byMonth = new Map<string, InvestmentReturnRow[]>();
  for (const r of rows) {
    const list = byMonth.get(r.period_month) ?? [];
    list.push(r);
    byMonth.set(r.period_month, list);
  }

  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodMonth, list]) => {
      const tracked = list.filter((r) => r.flows_tracked && r.investment_gain !== null);
      const sum = (xs: InvestmentReturnRow[], f: (r: InvestmentReturnRow) => number) =>
        xs.reduce((t, r) => t + f(r), 0);
      const gain = tracked.length > 0 ? sum(tracked, (r) => r.investment_gain ?? 0) : null;
      const denom = sum(tracked, (r) => r.start_balance + r.weighted_flow);
      return {
        period_month: periodMonth,
        period_start: list.reduce((m, r) => (r.period_start < m ? r.period_start : m), list[0].period_start),
        period_end: list.reduce((m, r) => (r.period_end > m ? r.period_end : m), list[0].period_end),
        month_label: list[0].month_label,
        start_balance: sum(list, (r) => r.start_balance),
        end_balance: sum(list, (r) => r.end_balance),
        contributions: sum(list, (r) => r.contributions),
        withdrawals: sum(list, (r) => r.withdrawals),
        net_flow: sum(list, (r) => r.net_flow),
        investment_gain: gain,
        return_pct: gain !== null && denom > 0 ? (gain / denom) * 100 : null,
      };
    });
}

/** Time-weighted return: chain-link monthly % returns. null if none usable. */
export function chainLink(monthlyPcts: (number | null)[]): number | null {
  const usable = monthlyPcts.filter((p): p is number => p !== null);
  if (usable.length === 0) return null;
  return (usable.reduce((acc, p) => acc * (1 + p / 100), 1) - 1) * 100;
}

export interface ReturnSummary {
  start_balance: number;
  end_balance: number;
  contributions: number;
  withdrawals: number;
  net_flow: number;
  dividends: number;
  interest: number;
  fees: number;
  investment_gain: number | null;
  twr_pct: number | null;
  /** First and last snapshot dates covered */
  from: string | null;
  to: string | null;
  /** Accounts whose deposits aren't tracked (excluded from gain/return) */
  untracked_accounts: string[];
}

export function summarize(rows: InvestmentReturnRow[]): ReturnSummary {
  const months = combineByMonth(rows);
  const sum = (f: (r: InvestmentReturnRow) => number) => rows.reduce((t, r) => t + f(r), 0);
  const gains = months.map((m) => m.investment_gain).filter((g): g is number => g !== null);
  return {
    start_balance: months[0]?.start_balance ?? 0,
    end_balance: months.at(-1)?.end_balance ?? 0,
    contributions: sum((r) => r.contributions),
    withdrawals: sum((r) => r.withdrawals),
    net_flow: sum((r) => r.net_flow),
    dividends: sum((r) => r.dividends),
    interest: sum((r) => r.interest),
    fees: sum((r) => r.fees),
    investment_gain: gains.length > 0 ? gains.reduce((a, b) => a + b, 0) : null,
    twr_pct: chainLink(months.map((m) => m.return_pct)),
    from: months[0]?.period_start ?? null,
    to: months.at(-1)?.period_end ?? null,
    untracked_accounts: [...new Set(rows.filter((r) => !r.flows_tracked).map((r) => r.account_name))].sort(),
  };
}

export interface GrowthPoint {
  /** Snapshot date, YYYY-MM-DD */
  date: string;
  label: string;
  /** Balance at the snapshot */
  balance: number;
  /** Opening balance + cumulative net contributions up to the snapshot */
  invested: number;
  /** balance - invested */
  growth: number;
}

/**
 * "Your money vs. market growth" series, one point per snapshot: what you've
 * put in (opening balance plus net deposits) next to what it's worth. Pass
 * tracked accounts only, or the gap includes untracked deposits. Build it from
 * every month (not a Year/Month-filtered subset) so the running total stays
 * right, then filter the points for display.
 */
export function growthSeries(rows: InvestmentReturnRow[]): GrowthPoint[] {
  const months = combineByMonth(rows);
  if (months.length === 0) return [];
  const points: GrowthPoint[] = [
    {
      date: months[0].period_start,
      label: snapshotLabel(months[0].period_start),
      balance: months[0].start_balance,
      invested: months[0].start_balance,
      growth: 0,
    },
  ];
  let invested = months[0].start_balance;
  for (const m of months) {
    invested += m.net_flow;
    points.push({
      date: m.period_end,
      label: snapshotLabel(m.period_end),
      balance: m.end_balance,
      invested,
      growth: m.end_balance - invested,
    });
  }
  return points;
}
