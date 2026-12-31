// Per-holding values and returns for the Holdings page, shared by the live
// app and demo mode.
//
// Inputs:
//   snapshots  one row per account per security per monthly snapshot
//              (get_investment_holdings)
//   flows      buys, sells, dividends and interest tied to a security
//              (get_investment_holding_flows); amount keeps the account's
//              sign, + = cash into the account
//
// For one holding between two snapshots of its account:
//   flow into the holding  buy (-amount) and sell (-amount); income paid out
//                          (dividend, interest) counts as money leaving it
//   gain                   end value - start value - net flow into the holding
//                          (so a cash dividend adds to the gain, and a
//                          reinvested one nets out against its buy)
//   return %               Modified Dietz, same as the account returns in
//                          investment-returns.ts; chain-linked over the period
// A holding that appears or disappears between snapshots has a start or end
// value of 0, so its row is kept and the gain is still counted.
//
// Cash-equivalent holdings (a money-market sweep such as VMFXX) show value
// and income, but no gain or return: deposits and withdrawals pass through
// them without a security on the transaction, so their flows aren't known.

import { chainLink, coveredMonth, type ReturnPeriod } from "@/lib/investment-returns";

export interface HoldingSnapshotRow {
  account_id: number;
  account_name: string;
  security_id: string;
  ticker: string | null;
  security_name: string | null;
  security_type: string | null;
  is_cash_equivalent: boolean;
  /** YYYY-MM-DD */
  snapshot_date: string;
  quantity: number | null;
  price: number | null;
  value: number;
  cost_basis: number | null;
}

export interface HoldingFlowRow {
  account_id: number;
  security_id: string | null;
  transaction_date: string;
  /** + = cash into the account */
  amount: number;
  flow_class: string;
}

export type HoldingCategory = "Cash" | "Mutual fund" | "ETF" | "Stock" | "Bond" | "Other" | "Not itemized";

export const HOLDING_CATEGORY_ORDER: HoldingCategory[] = [
  "Cash",
  "Mutual fund",
  "ETF",
  "Stock",
  "Bond",
  "Other",
  "Not itemized",
];

export function holdingCategory(securityType: string | null, isCashEquivalent: boolean): HoldingCategory {
  if (isCashEquivalent) return "Cash";
  switch ((securityType ?? "").toLowerCase()) {
    case "cash":
      return "Cash";
    case "mutual fund":
      return "Mutual fund";
    case "etf":
      return "ETF";
    case "equity":
      return "Stock";
    case "fixed income":
      return "Bond";
    default:
      return "Other";
  }
}

interface HoldingPeriodRow {
  key: string;
  period_month: string;
  start_value: number;
  end_value: number;
  net_flow: number;
  income: number;
  gain: number | null;
  return_pct: number | null;
}

export interface HoldingLine {
  key: string;
  account_id: number;
  account_name: string;
  security_id: string;
  ticker: string | null;
  name: string;
  category: HoldingCategory;
  is_cash_equivalent: boolean;
  /** Latest snapshot; 0 if the holding was sold */
  quantity: number | null;
  price: number | null;
  value: number;
  /** Share of the account's itemized value at the latest snapshot, % */
  weight_pct: number;
  /** What was put in: brokerage cost basis, or an estimate */
  cost_basis: number | null;
  cost_basis_estimated: boolean;
  /** Selected period; null when it can't be measured */
  net_flow: number;
  income: number;
  gain: number | null;
  return_pct: number | null;
  /** value - cost_basis (all time, not the selected period) */
  unrealized_gain: number | null;
}

export interface HoldingsView {
  lines: HoldingLine[];
  /** Latest snapshot date across accounts, or null with no snapshots */
  as_of: string | null;
  /** First snapshot date, when tracking started */
  first_snapshot: string | null;
  /** True once at least two snapshots exist, so returns can be measured */
  has_periods: boolean;
}

const keyOf = (accountId: number, securityId: string) => `${accountId}:${securityId}`;
const round2 = (n: number) => Math.round(n * 100) / 100;

function daysBetween(a: string, b: string): number {
  const toUtc = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

// Flow into the holding (see the header): buys and sells flip the account
// sign; income paid out leaves the holding.
function holdingFlow(f: HoldingFlowRow): number | null {
  switch (f.flow_class) {
    case "buy":
    case "sell":
    case "dividend":
    case "interest":
      return -f.amount;
    default:
      return null;
  }
}

function buildPeriods(snapshots: HoldingSnapshotRow[], flows: HoldingFlowRow[]): HoldingPeriodRow[] {
  const rows: HoldingPeriodRow[] = [];
  const byAccount = new Map<number, HoldingSnapshotRow[]>();
  for (const s of snapshots) {
    const list = byAccount.get(s.account_id) ?? [];
    list.push(s);
    byAccount.set(s.account_id, list);
  }
  const cashKeys = new Set(snapshots.filter((s) => s.is_cash_equivalent).map((s) => keyOf(s.account_id, s.security_id)));

  for (const [accountId, list] of byAccount) {
    const dates = [...new Set(list.map((s) => s.snapshot_date))].sort();
    const valueAt = new Map(list.map((s) => [`${keyOf(accountId, s.security_id)}@${s.snapshot_date}`, s.value]));
    const securities = [...new Set(list.map((s) => s.security_id))];
    const acctFlows = flows.filter((f) => f.account_id === accountId && f.security_id);

    for (let i = 0; i < dates.length - 1; i++) {
      const start = dates[i];
      const end = dates[i + 1];
      const days = daysBetween(start, end);
      for (const securityId of securities) {
        const key = keyOf(accountId, securityId);
        const startValue = valueAt.get(`${key}@${start}`);
        const endValue = valueAt.get(`${key}@${end}`);
        if (startValue === undefined && endValue === undefined) continue;

        const inPeriod = acctFlows.filter(
          (f) => f.security_id === securityId && f.transaction_date >= start && f.transaction_date < end
        );
        let net = 0;
        let weighted = 0;
        let income = 0;
        for (const f of inPeriod) {
          const flow = holdingFlow(f);
          if (flow === null) continue;
          net += flow;
          if (days > 0) weighted += (flow * daysBetween(f.transaction_date, end)) / days;
          if (f.flow_class === "dividend" || f.flow_class === "interest") income += f.amount;
        }

        const sv = startValue ?? 0;
        const ev = endValue ?? 0;
        const isCash = cashKeys.has(key);
        const gain = isCash ? null : ev - sv - net;
        const denom = sv + weighted;
        rows.push({
          key,
          period_month: coveredMonth(end),
          start_value: sv,
          end_value: ev,
          net_flow: net,
          income,
          gain,
          return_pct: gain !== null && denom > 0 ? (gain / denom) * 100 : null,
        });
      }
    }
  }
  return rows;
}

/** Same rule as rowsForPeriod in investment-returns.ts, measured from the latest month. */
function periodFilter(months: string[], period: ReturnPeriod): (m: string) => boolean {
  if (months.length === 0 || period === "all") return () => true;
  const latest = months.reduce((a, b) => (b > a ? b : a));
  if (period === "last") return (m) => m === latest;
  const year = latest.slice(0, 4);
  return (m) => m.startsWith(year);
}

export function buildHoldingsView(
  snapshots: HoldingSnapshotRow[],
  flows: HoldingFlowRow[],
  period: ReturnPeriod
): HoldingsView {
  if (snapshots.length === 0) {
    return { lines: [], as_of: null, first_snapshot: null, has_periods: false };
  }

  const periods = buildPeriods(snapshots, flows);
  const inPeriod = periodFilter(
    periods.map((p) => p.period_month),
    period
  );
  const selected = periods.filter((p) => inPeriod(p.period_month));

  // Latest snapshot per account: today's positions.
  const latestByAccount = new Map<number, string>();
  const firstByKey = new Map<string, string>();
  for (const s of snapshots) {
    const cur = latestByAccount.get(s.account_id);
    if (!cur || s.snapshot_date > cur) latestByAccount.set(s.account_id, s.snapshot_date);
    const k = keyOf(s.account_id, s.security_id);
    const first = firstByKey.get(k);
    if (!first || s.snapshot_date < first) firstByKey.set(k, s.snapshot_date);
  }
  const accountTotal = new Map<number, number>();
  for (const s of snapshots) {
    if (s.snapshot_date !== latestByAccount.get(s.account_id)) continue;
    accountTotal.set(s.account_id, (accountTotal.get(s.account_id) ?? 0) + s.value);
  }

  // Most recent snapshot row per holding (for name, type and cost basis),
  // and its value if it's in the account's latest snapshot.
  const latestRow = new Map<string, HoldingSnapshotRow>();
  for (const s of snapshots) {
    const k = keyOf(s.account_id, s.security_id);
    const cur = latestRow.get(k);
    if (!cur || s.snapshot_date > cur.snapshot_date) latestRow.set(k, s);
  }

  // Holdings to show: everything held now, plus anything sold during the period.
  const keys = new Set<string>();
  for (const [k, s] of latestRow) {
    if (s.snapshot_date === latestByAccount.get(s.account_id)) keys.add(k);
  }
  for (const p of selected) keys.add(p.key);

  const lines: HoldingLine[] = [...keys].map((k) => {
    const s = latestRow.get(k)!;
    const held = s.snapshot_date === latestByAccount.get(s.account_id);
    const value = held ? s.value : 0;
    const rows = selected.filter((p) => p.key === k);
    const gains = rows.map((r) => r.gain).filter((g): g is number => g !== null);

    // Cost basis: the brokerage's when reported, otherwise the value when
    // tracking started plus net buys since then.
    let costBasis: number | null = held ? s.cost_basis : null;
    let estimated = false;
    if (held && costBasis === null && !s.is_cash_equivalent) {
      const first = firstByKey.get(k)!;
      const firstValue = snapshots.find(
        (x) => keyOf(x.account_id, x.security_id) === k && x.snapshot_date === first
      )!.value;
      const netBuys = flows
        .filter(
          (f) =>
            f.account_id === s.account_id &&
            f.security_id === s.security_id &&
            f.transaction_date >= first &&
            (f.flow_class === "buy" || f.flow_class === "sell")
        )
        .reduce((t, f) => t - f.amount, 0);
      costBasis = round2(firstValue + netBuys);
      estimated = true;
    }

    const total = accountTotal.get(s.account_id) ?? 0;
    return {
      key: k,
      account_id: s.account_id,
      account_name: s.account_name,
      security_id: s.security_id,
      ticker: s.ticker,
      name: s.security_name ?? s.ticker ?? "Unknown security",
      category: holdingCategory(s.security_type, s.is_cash_equivalent),
      is_cash_equivalent: s.is_cash_equivalent,
      quantity: held ? s.quantity : 0,
      price: s.price,
      value,
      weight_pct: total > 0 ? (value / total) * 100 : 0,
      cost_basis: costBasis,
      cost_basis_estimated: estimated,
      net_flow: round2(rows.reduce((t, r) => t + r.net_flow, 0)),
      income: round2(rows.reduce((t, r) => t + r.income, 0)),
      gain: gains.length > 0 ? round2(gains.reduce((a, b) => a + b, 0)) : null,
      return_pct: chainLink(rows.map((r) => r.return_pct)),
      unrealized_gain: costBasis !== null && held ? round2(value - costBasis) : null,
    };
  });

  lines.sort(
    (a, b) => a.account_name.localeCompare(b.account_name) || b.value - a.value || a.name.localeCompare(b.name)
  );

  const allDates = snapshots.map((s) => s.snapshot_date).sort();
  return {
    lines,
    as_of: allDates.at(-1) ?? null,
    first_snapshot: allDates[0] ?? null,
    has_periods: periods.length > 0,
  };
}

// Subtotals show dollars only: per-holding returns can't be combined into a
// group return by adding them up.
export interface HoldingsTotals {
  value: number;
  income: number;
  gain: number | null;
  /** Sum of the lines with a cost basis (cash funds have none); null if none do */
  unrealized_gain: number | null;
}

export function totalsOf(lines: HoldingLine[]): HoldingsTotals {
  const gains = lines.map((l) => l.gain).filter((g): g is number => g !== null);
  const unrealized = lines.map((l) => l.unrealized_gain).filter((g): g is number => g !== null);
  return {
    value: lines.reduce((t, l) => t + l.value, 0),
    income: lines.reduce((t, l) => t + l.income, 0),
    gain: gains.length > 0 ? gains.reduce((a, b) => a + b, 0) : null,
    unrealized_gain: unrealized.length > 0 ? round2(unrealized.reduce((a, b) => a + b, 0)) : null,
  };
}
