import type { TransactionRow } from "@/lib/queries/dashboard";

// Finds recurring charges (subscriptions, memberships, fixed bills) in the
// transaction history: the same merchant, at a similar amount, on a regular
// cadence. Utility bills count even when the amount changes. Pure so it can be tested without Supabase or demo data.

/** Every `count` weeks or calendar months (every 5 months is { unit: "month", count: 5 }) */
export interface Cadence {
  unit: "week" | "month";
  count: number;
}

interface CadenceRule {
  cadence: Cadence;
  /** Nominal length, used for cost math */
  days: number;
  /** Interval range (inclusive) that counts as this cadence */
  min: number;
  max: number;
}

export function cadenceLabel({ unit, count }: Cadence): string {
  if (unit === "week") return count === 1 ? "Weekly" : `Every ${count} weeks`;
  if (count === 1) return "Monthly";
  if (count === 3) return "Quarterly";
  if (count === 12) return "Yearly";
  return `Every ${count} months`;
}

/** Longest schedule looked for */
const MAX_MONTHS = 12;
/** Schedules this long or longer can be found from two charges at one price */
const TWO_CHARGE_MIN_MONTHS = 4;

const DAYS_PER_MONTH = 30.4375;
const DAYS_PER_YEAR = 365.25;
/** Share of intervals that must fall in the cadence band */
const MIN_REGULAR_SHARE = 0.75;
/** Share of back-to-back charges that must be about the same amount */
const MIN_SIMILAR_SHARE = 0.6;
/** Smallest change between charges reported as a price change */
export const PRICE_CHANGE_MIN = 0.5;

/** Detection reads the same rows as the Transactions tab, so each charge can show them. */
export type RecurringInput = TransactionRow;

export interface Charge {
  date: string;
  /** Positive: the size of the charge */
  amount: number;
  /** The account the charge was made to */
  account: string;
  /** The transaction(s) behind this charge: more than one when a day had several */
  transactions: TransactionRow[];
}

export interface PriceChange {
  from: number;
  to: number;
  /** Date of the first charge at the new price */
  date: string;
}

export interface RecurringCharge {
  /** Unique per row: one vendor can bill several subscriptions at different prices */
  id: string;
  /** The vendor name as it appears on the most recent charge */
  vendor: string;
  category: string | null;
  /** The account the most recent charge went to */
  account: string;
  cadence: Cadence;
  /** Every charge, oldest first */
  charges: Charge[];
  firstDate: string;
  lastDate: string;
  lastAmount: number;
  nextExpectedDate: string;
  /** True for a utility bill whose amount or payment date moves around; its costs use an average */
  varies: boolean;
  /** Last amount (average bill when `varies`) spread over a month: a yearly $120 charge is $10 */
  monthlyCost: number;
  annualCost: number;
  /** "lapsed" once a charge is well past due: probably cancelled */
  status: "active" | "lapsed";
  /** The latest price change, if the current price differs from an earlier one */
  priceChange: PriceChange | null;
}

/** A flag the user set on the Subscriptions tab: looks recurring, but isn't a subscription */
export interface NotSubscription {
  id: string;
  vendor: string;
  account: string;
  /** null when the flagged purchase no longer repeats on a schedule */
  cadence: Cadence | null;
  lastAmount: number;
  lastDate: string;
  /** The flagged transactions behind this entry; unflag them all to restore it */
  flaggedIds: number[];
}

export interface RecurringSummary {
  charges: RecurringCharge[];
  activeCount: number;
  /** Active charges only */
  monthlyTotal: number;
  annualTotal: number;
  /** Active charges whose latest price change was an increase */
  priceIncreases: RecurringCharge[];
}

const DAY_MS = 86_400_000;

function toDay(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Same day of the month `n` months later, held to the month's last day (Jan 31 -> Feb 28) */
function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Same merchant despite case and spacing differences in the raw name */
export function vendorKey(vendor: string): string {
  return vendor.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Close enough to be the same recurring price: within $1 or 5% */
function similarAmount(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(1, 0.05 * Math.max(a, b));
}

/**
 * The schedule a typical gap points to. Bands allow for weekends, short months
 * and posting delays: weekly 5-9 days, every 2 weeks 12-17, and every N months
 * within 10% (at least 5 days) of N average months.
 */
function cadenceFor(intervalDays: number): CadenceRule | null {
  if (intervalDays >= 5 && intervalDays <= 9) return { cadence: { unit: "week", count: 1 }, days: 7, min: 5, max: 9 };
  if (intervalDays >= 12 && intervalDays <= 17) return { cadence: { unit: "week", count: 2 }, days: 14, min: 12, max: 17 };
  const months = Math.round(intervalDays / DAYS_PER_MONTH);
  if (months < 1 || months > MAX_MONTHS) return null;
  const days = months * DAYS_PER_MONTH;
  const tolerance = Math.max(5, days * 0.1);
  if (Math.abs(intervalDays - days) > tolerance) return null;
  return { cadence: { unit: "month", count: months }, days, min: days - tolerance, max: days + tolerance };
}

/**
 * The last time the price moved by at least PRICE_CHANGE_MIN. Charges after
 * that are all at the new price, so it is the price being paid now. Needs the
 * old price to have held for two charges in a row, when there are two.
 */
function latestPriceChange(charges: Charge[]): PriceChange | null {
  for (let i = charges.length - 1; i > 0; i--) {
    const prev = charges[i - 1].amount;
    const cur = charges[i].amount;
    if (Math.abs(cur - prev) >= PRICE_CHANGE_MIN) {
      // A bill that wobbles (e.g. usage-based) has no steady old price to compare to.
      if (i >= 2 && Math.abs(prev - charges[i - 2].amount) >= PRICE_CHANGE_MIN) return null;
      return { from: prev, to: cur, date: charges[i].date };
    }
  }
  return null;
}

/** Plaid's detail for a utility bill (electric, water, internet...), kept in notes. Rent has its own. */
const UTILITY_DETAIL = /^RENT_AND_UTILITIES_(?!RENT$)/;

/**
 * Whether a transaction is a utility bill. RENT_AND_UTILITIES alone isn't enough, since
 * rent shares that category, so it goes by Plaid's detail or the app's own Utilities category.
 */
function isUtility(r: RecurringInput): boolean {
  return r.category === "Utilities" || UTILITY_DETAIL.test(r.notes?.trim() ?? "");
}

/** Two charges on one day (e.g. a split payment) count as one. Input is date-sorted. */
function oneChargePerDay(charges: Charge[]): Charge[] {
  const out: Charge[] = [];
  for (const c of charges) {
    const prev = out[out.length - 1];
    if (prev?.date === c.date) {
      prev.amount = round2(prev.amount + c.amount);
      prev.account = c.account;
      prev.transactions = [...prev.transactions, ...c.transactions];
    } else out.push({ ...c });
  }
  return out;
}

/** Groups charges at about the same price, keeping date order within each group. */
function clusterByAmount(charges: Charge[]): Charge[][] {
  const clusters: Charge[][] = [];
  for (const c of charges) {
    const home = clusters.find((cl) => similarAmount(cl[0].amount, c.amount));
    if (home) home.push(c);
    else clusters.push([c]);
  }
  return clusters;
}

/** Returns the recurring pattern in one vendor's charges, or null if there isn't one. */
function analyzeCharges(
  id: string,
  vendor: string,
  category: string | null,
  charges: Charge[],
  asOfDay: number
): RecurringCharge | null {
  if (charges.length < 2) return null;

  const days = charges.map((c) => toDay(c.date));
  const intervals = days.slice(1).map((d, i) => d - days[i]);
  const rule = cadenceFor(median(intervals));
  if (!rule) return null;

  // Two charges rarely show a pattern, but a long schedule (every few months
  // or yearly) may have only two in the history. Allow those at one price.
  if (charges.length === 2) {
    const long = rule.cadence.unit === "month" && rule.cadence.count >= TWO_CHARGE_MIN_MONTHS;
    if (!long || Math.abs(charges[0].amount - charges[1].amount) >= PRICE_CHANGE_MIN) return null;
  }

  const regular = intervals.filter((n) => n >= rule.min && n <= rule.max).length;
  if (regular / intervals.length < MIN_REGULAR_SHARE) return null;

  // Rules out places visited about monthly at a different total each time.
  const similar = charges.slice(1).filter((c, i) => similarAmount(c.amount, charges[i].amount)).length;
  if (similar / intervals.length < MIN_SIMILAR_SHARE) return null;

  const last = charges[charges.length - 1];
  const nextDate =
    rule.cadence.unit === "month"
      ? addMonths(last.date, rule.cadence.count)
      : fromDay(days[days.length - 1] + rule.days);
  const nextDay = toDay(nextDate);
  // A late charge isn't a cancellation: allow a quarter of the cycle, at least 5 days.
  const grace = Math.max(5, Math.round(rule.days * 0.25));
  const monthlyCost = round2((last.amount * DAYS_PER_MONTH) / rule.days);

  return {
    id,
    vendor,
    category,
    cadence: rule.cadence,
    charges,
    firstDate: charges[0].date,
    lastDate: last.date,
    account: last.account,
    lastAmount: last.amount,
    nextExpectedDate: nextDate,
    monthlyCost,
    annualCost: round2((last.amount * DAYS_PER_YEAR) / rule.days),
    status: asOfDay > nextDay + grace ? "lapsed" : "active",
    varies: false,
    priceChange: latestPriceChange(charges),
  };
}

/**
 * A utility is a recurring bill even when each one is a different amount and is
 * paid early or late, so this skips the regularity and similar-amount checks
 * and only needs three charges that point to a schedule.
 */
function analyzeUtility(
  id: string,
  vendor: string,
  category: string | null,
  charges: Charge[],
  asOfDay: number
): RecurringCharge | null {
  if (charges.length < 3) return null;

  const days = charges.map((c) => toDay(c.date));
  const intervals = days.slice(1).map((d, i) => d - days[i]);
  // A late payment makes one gap long and the next short, which the average evens out.
  const average = (days[days.length - 1] - days[0]) / intervals.length;
  const rule = cadenceFor(median(intervals)) ?? cadenceFor(average);
  if (!rule) return null;

  const last = charges[charges.length - 1];
  const lastDay = days[days.length - 1];
  const nextDate =
    rule.cadence.unit === "month" ? addMonths(last.date, rule.cadence.count) : fromDay(lastDay + rule.days);
  // The last year's average, so one winter or summer bill doesn't set the yearly cost.
  const recent = charges.filter((_, i) => days[i] > lastDay - 365);
  const bill = recent.reduce((s, c) => s + c.amount, 0) / recent.length;

  return {
    id,
    vendor,
    category,
    cadence: rule.cadence,
    charges,
    firstDate: charges[0].date,
    lastDate: last.date,
    account: last.account,
    lastAmount: last.amount,
    nextExpectedDate: nextDate,
    monthlyCost: round2((bill * DAYS_PER_MONTH) / rule.days),
    annualCost: round2((bill * DAYS_PER_YEAR) / rule.days),
    // Payment dates move around, so allow a whole extra cycle before calling it stopped.
    status: asOfDay > toDay(nextDate) + rule.days ? "lapsed" : "active",
    varies: true,
    priceChange: null,
  };
}

/**
 * Finds recurring charges among expense transactions that count toward P&L
 * (transfers and card payments are left out). `asOf` (YYYY-MM-DD) decides
 * which charges are still active.
 */
export function detectRecurringCharges(rows: RecurringInput[], asOf: string): RecurringSummary {
  const groups = new Map<string, { vendor: string; category: string | null; utility: boolean; charges: Charge[] }>();

  const sorted = rows
    .filter((r) => r.pnl_flag && r.amount < 0 && r.vendor_name?.trim())
    .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));

  for (const r of sorted) {
    const key = vendorKey(r.vendor_name!);
    let g = groups.get(key);
    if (!g) {
      g = { vendor: r.vendor_name!.trim(), category: r.category, utility: false, charges: [] };
      groups.set(key, g);
    }
    // Newest row wins, so the name and category match what the user sees now.
    g.vendor = r.vendor_name!.trim();
    g.category = r.category ?? g.category;
    g.utility ||= isUtility(r);
    g.charges.push({ date: r.transaction_date.slice(0, 10), amount: round2(-r.amount), account: r.account_name, transactions: [r] });
  }

  const asOfDay = toDay(asOf);
  const charges: RecurringCharge[] = [];
  for (const [key, g] of groups) {
    // The vendor's whole history first, which follows a subscription through price changes.
    const history = oneChargePerDay(g.charges);
    const whole =
      analyzeCharges(key, g.vendor, g.category, history, asOfDay) ??
      (g.utility ? analyzeUtility(key, g.vendor, g.category, history, asOfDay) : null);
    if (whole) {
      charges.push(whole);
      continue;
    }
    // Otherwise one-off purchases may hide a subscription from the same vendor
    // (a membership plus ordinary orders, or several plans on one bill), so try
    // each price on its own.
    for (const cluster of clusterByAmount(g.charges)) {
      const found = analyzeCharges(
        `${key}|${cluster[0].amount}`,
        g.vendor,
        g.category,
        oneChargePerDay(cluster),
        asOfDay
      );
      if (found) charges.push(found);
    }
  }

  // Active first, then the most expensive.
  charges.sort(
    (a, b) =>
      Number(a.status === "lapsed") - Number(b.status === "lapsed") ||
      b.monthlyCost - a.monthlyCost ||
      a.vendor.localeCompare(b.vendor)
  );

  return summarize(charges);
}

/** Totals over a list of recurring charges. */
function summarize(charges: RecurringCharge[]): RecurringSummary {
  const active = charges.filter((c) => c.status === "active");
  const monthlyTotal = round2(active.reduce((s, c) => s + c.monthlyCost, 0));
  return {
    charges,
    activeCount: active.length,
    monthlyTotal,
    annualTotal: round2(active.reduce((s, c) => s + c.annualCost, 0)),
    priceIncreases: active.filter((c) => c.priceChange && c.priceChange.to > c.priceChange.from),
  };
}

/**
 * The transactions to flag when a charge is marked "not a subscription": all of
 * them. Charges have no stored id, and one vendor's history can be split by
 * price once a one-off purchase breaks its schedule, so every part needs a flag.
 */
export function chargeTransactionIds(charge: RecurringCharge): number[] {
  return charge.charges.flatMap((c) => c.transactions).map((t) => t.transaction_id);
}

/**
 * Splits out the charges marked "not a subscription": any that contain a
 * flagged transaction. Flagged transactions no longer in a recurring charge
 * join their vendor's entry, or get one of their own, so every flag can be
 * seen and removed. `rows` should include pending ones even when the toggle
 * hides them from `charges`, or their flags would survive a restore.
 */
export function applyExclusions(
  charges: RecurringCharge[],
  rows: RecurringInput[],
  excludedIds: number[]
): RecurringSummary & { notSubscriptions: NotSubscription[] } {
  const flagged = new Set(excludedIds);
  const matched = new Set<number>();
  const kept: RecurringCharge[] = [];
  const notSubscriptions: NotSubscription[] = [];
  const byVendor = new Map<string, NotSubscription>();

  for (const c of charges) {
    const flaggedIds = chargeTransactionIds(c).filter((id) => flagged.has(id));
    if (flaggedIds.length === 0) {
      kept.push(c);
      continue;
    }
    flaggedIds.forEach((id) => matched.add(id));
    const { id, vendor, account, cadence, lastAmount, lastDate } = c;
    const item = { id, vendor, account, cadence, lastAmount, lastDate, flaggedIds };
    notSubscriptions.push(item);
    if (!byVendor.has(vendorKey(vendor))) byVendor.set(vendorKey(vendor), item);
  }

  // Posted before pending, then newest: the first row per vendor sets the amount
  // and date shown, and the toggle may be hiding pending ones.
  const leftovers = rows
    .filter((r) => flagged.has(r.transaction_id) && !matched.has(r.transaction_id))
    .sort(
      (a, b) =>
        Number(a.is_pending) - Number(b.is_pending) || b.transaction_date.localeCompare(a.transaction_date)
    );
  for (const r of leftovers) {
    const vendor = r.vendor_name?.trim() || "Unknown";
    const existing = byVendor.get(vendorKey(vendor));
    if (existing) {
      existing.flaggedIds.push(r.transaction_id);
      continue;
    }
    const item: NotSubscription = {
      id: `flagged|${vendorKey(vendor)}`,
      vendor,
      account: r.account_name,
      cadence: null,
      lastAmount: round2(Math.abs(r.amount)),
      lastDate: r.transaction_date.slice(0, 10),
      flaggedIds: [r.transaction_id],
    };
    notSubscriptions.push(item);
    byVendor.set(vendorKey(vendor), item);
  }

  notSubscriptions.sort((a, b) => a.vendor.localeCompare(b.vendor));
  return { ...summarize(kept), notSubscriptions };
}
