// Net worth over time. One pure function used by the live app and demo mode,
// so both show the same numbers (and the math has unit tests).
//
// One point per month, valued at the month's last day (today for the current
// month):
//   cash         bank accounts (Checking, Savings, CD): latest seed balance on
//                or before the date + transactions after the seed, up to the
//                date. Same rule as get_account_balances.
//                Plus the cash held inside investment accounts (holdings the
//                Holdings page files under "Cash", e.g. Northfield's CUR:USD and
//                Lakeside's VMFXX), from the holdings snapshot taken with the
//                balance snapshot. Months before holdings were tracked leave
//                that cash under investments.
//   investments  latest balance snapshot on or before the day after the date,
//                minus the cash above. Snapshots are taken on the 1st, so the
//                Aug 1 snapshot is the July month-end value. Same snapshots as
//                the Investments page.
//   debt         credit cards: what's owed, from the same rule as cash (seed
//                + transactions after it). A card's balance is negative when
//                you owe money (seed -350 = owe $350; charges are negative,
//                payments positive), so debt = -balance.
//                Active loans: original principal - payments tagged to the
//                loan up to the date. Same rule as get_active_loans, so (like
//                the Loans page) payments count in full, interest included.
//   net worth    cash + investments - debt
//
// Home and car values aren't tracked yet, so a mortgage or car loan counts
// only as debt.

export interface NetWorthAccount {
  account_id: number;
  account_name: string;
  account_type: string;
}

export interface NetWorthSeed {
  account_id: number;
  balance: number;
  recorded_date: string;
}

export interface NetWorthTransaction {
  account_id: number;
  amount: number;
  transaction_date: string;
  is_pending: boolean;
  loan_id: number | null;
}

export interface NetWorthLoan {
  loan_id: number;
  loan_name: string;
  /** Original principal */
  balance: number;
  is_active: boolean;
  is_mortgage?: boolean;
}

export interface NetWorthHolding {
  account_id: number;
  snapshot_date: string;
  value: number;
  /** The Holdings page's "Cash" category */
  is_cash: boolean;
}

export interface NetWorthInput {
  accounts: NetWorthAccount[];
  seeds: NetWorthSeed[];
  transactions: NetWorthTransaction[];
  loans: NetWorthLoan[];
  holdings?: NetWorthHolding[];
  /** YYYY-MM-DD; the last point is valued on this date */
  today: string;
  includePending: boolean;
}

export type NetWorthCategory = "cash" | "investments" | "debt";

export interface NetWorthLine {
  name: string;
  category: NetWorthCategory;
  /** Debt is positive: the amount owed */
  value: number;
}

export interface NetWorthPoint {
  /** Date the point is valued on, YYYY-MM-DD */
  as_of: string;
  /** "Jul 2026" */
  label: string;
  cash: number;
  investments: number;
  debt: number;
  net_worth: number;
  /** Date of the investment snapshot used, null if none */
  investments_as_of: string | null;
  /** Whether cash inside investment accounts was split out (holdings known) */
  brokerage_cash_split: boolean;
  lines: NetWorthLine[];
  /** Included accounts with no balance yet on this date (left out of the totals) */
  missing: string[];
}

export interface NetWorthResult {
  points: NetWorthPoint[];
  /** A mortgage is counted as debt; the home's value isn't tracked as an asset */
  has_mortgage: boolean;
  /** First month whose brokerage cash is split out, null if never */
  brokerage_cash_from: string | null;
}

type Kind = "cash" | "investments" | "card";

function accountKind(a: NetWorthAccount): Kind {
  const type = a.account_type.trim().toLowerCase();
  if (type === "investment") return "investments";
  if (type === "credit card") return "card";
  return "cash";
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function monthEnd(monthStart: string): string {
  const [y, m] = monthStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function nextMonth(monthStart: string): string {
  const [y, m] = monthStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

function monthLabel(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function groupBy<T>(rows: T[], key: (r: T) => number): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = map.get(k) ?? [];
    list.push(r);
    map.set(k, list);
  }
  return map;
}

/** Latest seed on or before `date`, from seeds sorted by date. */
function latestOnOrBefore(sorted: NetWorthSeed[], date: string): NetWorthSeed | null {
  let found: NetWorthSeed | null = null;
  for (const s of sorted) {
    if (s.recorded_date > date) break;
    found = s;
  }
  return found;
}

export function buildNetWorthSeries(input: NetWorthInput): NetWorthResult {
  const { accounts, seeds, loans, today, includePending } = input;
  const holdings = input.holdings ?? [];
  const transactions = input.transactions.filter((t) => includePending || !t.is_pending);

  const included = accounts.map((a) => ({ ...a, kind: accountKind(a) }));

  const seedsByAccount = groupBy(
    seeds.map((s) => ({ ...s, balance: Number(s.balance) })),
    (s) => s.account_id
  );
  for (const list of seedsByAccount.values()) list.sort((a, b) => a.recorded_date.localeCompare(b.recorded_date));

  const txByAccount = groupBy(transactions, (t) => t.account_id);
  const paymentsByLoan = groupBy(
    transactions.filter((t) => t.loan_id != null),
    (t) => t.loan_id as number
  );

  // Cash held inside each investment account, per holdings snapshot date.
  const brokerageCash = new Map<string, number>();
  const holdingDates = new Set<string>();
  for (const h of holdings) {
    const key = `${h.account_id}:${h.snapshot_date}`;
    holdingDates.add(key);
    if (h.is_cash) brokerageCash.set(key, (brokerageCash.get(key) ?? 0) + Number(h.value));
  }

  const activeLoans = loans.filter((l) => l.is_active);
  const hasMortgage = activeLoans.some((l) => l.is_mortgage);

  // History starts with the month of the first balance of any account.
  const firstDates = included
    .map((a) => seedsByAccount.get(a.account_id)?.[0]?.recorded_date)
    .filter((d): d is string => !!d && d <= today);
  if (firstDates.length === 0) return { points: [], has_mortgage: hasMortgage, brokerage_cash_from: null };
  const start = firstDates.reduce((m, d) => (d < m ? d : m)).slice(0, 8) + "01";

  const points: NetWorthPoint[] = [];
  for (let month = start; month <= today; month = nextMonth(month)) {
    const asOf = monthEnd(month) < today ? monthEnd(month) : today;
    const lines: NetWorthLine[] = [];
    const missing: string[] = [];
    let investmentsAsOf: string | null = null;
    let cashSplit = false;

    for (const a of included) {
      const list = seedsByAccount.get(a.account_id) ?? [];
      if (a.kind === "investments") {
        const snap = latestOnOrBefore(list, addDays(asOf, 1));
        if (!snap) {
          missing.push(a.account_name);
          continue;
        }
        if (!investmentsAsOf || snap.recorded_date > investmentsAsOf) investmentsAsOf = snap.recorded_date;
        const key = `${a.account_id}:${snap.recorded_date}`;
        const cash = holdingDates.has(key) ? round2(brokerageCash.get(key) ?? 0) : 0;
        if (holdingDates.has(key)) cashSplit = true;
        lines.push({ name: a.account_name, category: "investments", value: round2(snap.balance - cash) });
        if (cash !== 0) lines.push({ name: `${a.account_name} (cash)`, category: "cash", value: cash });
      } else {
        // Bank account or credit card: seed + transactions after it.
        const seed = latestOnOrBefore(list, asOf);
        if (!seed) {
          missing.push(a.account_name);
          continue;
        }
        const after = (txByAccount.get(a.account_id) ?? [])
          .filter((t) => t.transaction_date > seed.recorded_date && t.transaction_date <= asOf)
          .reduce((sum, t) => sum + Number(t.amount), 0);
        const balance = round2(seed.balance + after);
        lines.push(
          a.kind === "card"
            ? { name: a.account_name, category: "debt", value: round2(-balance) }
            : { name: a.account_name, category: "cash", value: balance }
        );
      }
    }

    for (const l of activeLoans) {
      const paid = Math.abs(
        (paymentsByLoan.get(l.loan_id) ?? [])
          .filter((t) => t.transaction_date <= asOf)
          .reduce((sum, t) => sum + Number(t.amount), 0)
      );
      lines.push({ name: l.loan_name, category: "debt", value: round2(Number(l.balance) - paid) });
    }

    const total = (c: NetWorthCategory) =>
      round2(lines.filter((x) => x.category === c).reduce((sum, x) => sum + x.value, 0));
    const cash = total("cash");
    const investments = total("investments");
    const debt = total("debt");

    points.push({
      as_of: asOf,
      label: monthLabel(asOf),
      cash,
      investments,
      debt,
      net_worth: round2(cash + investments - debt),
      investments_as_of: investmentsAsOf,
      brokerage_cash_split: cashSplit,
      lines,
      missing,
    });
  }

  const firstSplit = points.find((p) => p.brokerage_cash_split);
  return {
    points,
    has_mortgage: hasMortgage,
    brokerage_cash_from: firstSplit ? firstSplit.label : null,
  };
}
