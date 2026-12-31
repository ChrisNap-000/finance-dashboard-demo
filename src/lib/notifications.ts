// Decides which push notifications to send. Pure, so it can be tested without
// Supabase or a phone. scripts/send-notifications.mjs loads the data, calls
// this and sends the result.
//
// The script runs this file directly in Node, so imports of other files here
// must be `import type` or end in .ts.

import type { PlaidConnection } from "@/lib/connection-health";
import type { SyncStatusRow, SyncType } from "@/lib/data-freshness";
import type { RecurringCharge } from "@/lib/recurring-charges";
import { budgetStatus } from "./budget-calculations.ts";
import { connectionHealth, connectionsNeedingAttention } from "./connection-health.ts";
import { formatCurrency } from "./format.ts";
import { chargeTransactionIds, vendorKey } from "./recurring-charges.ts";

/** Every alert, in the order Settings lists them. Each value is a column of notification_settings. */
export const ALERT_TYPES = [
  {
    value: "new_records",
    label: "New records",
    description: "How many transactions a sync added.",
  },
  {
    value: "budget",
    label: "Budgets",
    description: "A category reaches 80% of its budget, then goes over. Posted transactions only.",
  },
  {
    value: "subscription",
    label: "Subscriptions due",
    description: "The day before a charge on the Subscriptions tab is expected.",
  },
  {
    value: "suspicious",
    label: "Unusual transactions",
    description:
      "A new vendor over $200, at least 3 times what you usually pay a vendor, or the same charge twice in a day.",
  },
  {
    value: "connection",
    label: "Failed connections",
    description: "A bank needs attention or a sync failed. Repeats weekly until it's fixed.",
  },
  {
    value: "retirement",
    label: "Retirement balance",
    description: "From the 1st of the month, every 3 days until you add the balance.",
  },
] as const;

export type AlertType = (typeof ALERT_TYPES)[number]["value"];

export type NotificationSettings = Record<AlertType, boolean> & {
  /** Names and amounts in the message, which can show on a locked phone */
  show_details: boolean;
};

/** Used until the user changes something. Same as the column defaults in sql/08_notifications.sql. */
export const DEFAULT_SETTINGS: NotificationSettings = {
  new_records: true,
  budget: true,
  subscription: true,
  suspicious: true,
  connection: true,
  retirement: true,
  show_details: false,
};

export interface Alert {
  type: AlertType;
  /** Names one situation. It isn't sent again while its key is in the log */
  key: string;
  /** Send again after this many days if it's still true */
  repeatDays?: number;
  /** Safe to show on a locked phone */
  plain: string;
  /** With names and amounts */
  detail: string;
}

/** What the phone receives (public/sw.js reads it) */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** When each alert key was last sent */
export type SentLog = ReadonlyMap<string, Date>;

const DAY_MS = 86_400_000;

/** The app's day, wherever the job runs */
const TIME_ZONE = "America/New_York";

/** Today's date (YYYY-MM-DD) in the app's time zone */
export function localToday(now: Date): string {
  // Canada writes dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

/** The date `days` after `date`, both YYYY-MM-DD */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** "December" for 2026-12 */
const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// ---- New records ----

const NEW_RECORDS_KEY = "new_records";

/** Count rows added after this: the last summary, or a day ago. Never more than a week back. */
export function newRecordsSince(sent: SentLog, now: Date): Date {
  const last = sent.get(NEW_RECORDS_KEY);
  if (!last) return new Date(now.getTime() - DAY_MS);
  return new Date(Math.max(last.getTime(), now.getTime() - 7 * DAY_MS));
}

export function newRecordAlerts(counts: { bank: number; investment: number }): Alert[] {
  const parts = [
    counts.bank > 0 && plural(counts.bank, "new transaction"),
    counts.investment > 0 && plural(counts.investment, "new investment transaction"),
  ].filter(Boolean);
  if (parts.length === 0) return [];
  const text = parts.join(" and ");
  // The count already starts at the last summary, so the log must not hold it back
  return [{ type: "new_records", key: NEW_RECORDS_KEY, repeatDays: 0, plain: text, detail: text }];
}

// ---- Budgets ----

/** A row of get_budget_vs_actual (sql/05_budgets_and_subscriptions.sql) */
export interface BudgetRow {
  category: string;
  /** null when the category has spending but no budget */
  budget_amount: number | null;
  spent: number;
}

/** Days into a month that last month's budgets are still checked: late purchases take a few days to post */
const LATE_POSTING_DAYS = 5;

/** The months (YYYY-MM) to check: this one, and last month while its purchases may still be posting. */
export function budgetMonths(today: string): string[] {
  const month = today.slice(0, 7);
  if (Number(today.slice(8)) > LATE_POSTING_DAYS) return [month];
  return [addDays(`${month}-01`, -1).slice(0, 7), month];
}

/** One alert at 80% and one over 100%, each once per category per month. `rows` are that month's. */
export function budgetAlerts(rows: BudgetRow[], month: string, today: string, sent: SentLog): Alert[] {
  const past = month < today.slice(0, 7);
  return rows.flatMap((r): Alert[] => {
    if (!r.budget_amount) return [];
    const status = budgetStatus((r.spent / r.budget_amount) * 100);
    // Being close to the budget of a month that is over isn't useful
    if (status === "ok" || (past && status === "warn")) return [];
    const overKey = `budget:${month}:over:${r.category}`;
    // A refund after going over isn't news
    if (status === "warn" && sent.has(overKey)) return [];
    const text = past
      ? `went over budget in ${monthName(month)}`
      : status === "over"
        ? "is over budget"
        : "is close to its budget";
    return [
      {
        type: "budget",
        key: status === "over" ? overKey : `budget:${month}:warn:${r.category}`,
        plain: `${r.category} ${text}`,
        detail: `${r.category} ${text}: ${formatCurrency(r.spent)} of ${formatCurrency(r.budget_amount)}`,
      },
    ];
  });
}

// ---- Subscriptions due ----

/**
 * Charges expected tomorrow. Also today, in case yesterday's job didn't run.
 * `charges` are the ones the Subscriptions tab shows, so without the ones marked
 * "not a subscription".
 */
export function subscriptionAlerts(charges: RecurringCharge[], today: string): Alert[] {
  const tomorrow = addDays(today, 1);
  return charges
    .filter((c) => c.status === "active" && (c.nextExpectedDate === tomorrow || c.nextExpectedDate === today))
    .map((c) => {
      const day = c.nextExpectedDate === today ? "today" : "tomorrow";
      return {
        type: "subscription",
        key: `subscription:${c.id}:${c.nextExpectedDate}`,
        plain: `A subscription is due ${day}`,
        detail: `${c.vendor} is due ${day}, last charge ${formatCurrency(c.lastAmount)}`,
      };
    });
}

// ---- Unusual transactions ----

/** A row of get_user_transactions (sql/08_notifications.sql) */
export interface CheckedTransaction {
  transaction_id: number;
  transaction_date: string;
  vendor_name: string | null;
  amount: number;
  pnl_flag: boolean;
  inserted_at: string;
}

/** A first purchase from a vendor above this is unusual */
const NEW_VENDOR_MIN = 200;
/** This many times a vendor's usual amount is unusual */
const USUAL_MULTIPLE = 3;
/** Charges needed before a vendor has a usual amount */
const USUAL_MIN_CHARGES = 3;
/** Below this, 3 times the usual is still small, such as a $4 coffee and a $13 lunch */
const USUAL_MIN_AMOUNT = 25;
/** Only look at rows added this recently. The log keeps them from repeating */
const NEW_FOR_DAYS = 3;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Why a charge is unusual given the vendor's earlier charges, or null. A subscription is only checked for double billing. */
function unusualReason(row: CheckedTransaction, earlier: CheckedTransaction[], isSubscription: boolean): string | null {
  const amount = -row.amount;
  if (earlier.some((r) => r.transaction_date === row.transaction_date && r.amount === row.amount)) {
    return "charged more than once that day";
  }
  if (isSubscription) return null;
  if (earlier.length === 0) return amount > NEW_VENDOR_MIN ? "first charge from this vendor" : null;
  if (earlier.length < USUAL_MIN_CHARGES || amount < USUAL_MIN_AMOUNT) return null;
  const usual = median(earlier.map((r) => -r.amount));
  return amount >= usual * USUAL_MULTIPLE ? `usually about ${formatCurrency(usual)}` : null;
}

/**
 * New spending that breaks a simple rule. This isn't fraud detection. Transfers
 * and card payments don't count (pnl_flag). Known subscriptions only alert when
 * they charge the same amount twice in a day.
 */
export function suspiciousAlerts(rows: CheckedTransaction[], subscriptions: RecurringCharge[], now: Date): Alert[] {
  const known = new Set(subscriptions.filter((c) => c.status === "active").flatMap(chargeTransactionIds));
  const newSince = now.getTime() - NEW_FOR_DAYS * DAY_MS;
  const byVendor = new Map<string, CheckedTransaction[]>();
  const alerts: Alert[] = [];

  const spending = rows
    .filter((r) => r.pnl_flag && r.amount < 0 && r.vendor_name?.trim())
    .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date) || a.transaction_id - b.transaction_id);

  for (const row of spending) {
    const vendor = row.vendor_name!.trim();
    const earlier = byVendor.get(vendorKey(vendor)) ?? [];
    byVendor.set(vendorKey(vendor), [...earlier, row]);
    if (new Date(row.inserted_at).getTime() < newSince) continue;
    const reason = unusualReason(row, earlier, known.has(row.transaction_id));
    if (!reason) continue;
    alerts.push({
      type: "suspicious",
      key: `suspicious:${row.transaction_id}`,
      plain: "A transaction looks unusual",
      detail: `${vendor}, ${formatCurrency(-row.amount)}: ${reason}`,
    });
  }
  return alerts;
}

// ---- Failed connections and syncs ----

const SYNC_CONNECTION: Record<SyncType, PlaidConnection["connection_type"]> = {
  transactions: "bank",
  investment_transactions: "investment",
  investment_balances: "investment",
};

const SYNC_NAMES: Record<SyncType, string> = {
  transactions: "bank transaction",
  investment_transactions: "investment transaction",
  investment_balances: "investment balance",
};

const CONNECTION_REPEAT_DAYS = 7;

export function connectionAlerts(connections: PlaidConnection[], syncs: SyncStatusRow[], now: Date): Alert[] {
  const broken = connectionsNeedingAttention(connections, now);
  const alerts: Alert[] = broken.map((c) => ({
    type: "connection",
    key: `connection:${c.id}`,
    repeatDays: CONNECTION_REPEAT_DAYS,
    plain: "A connection needs attention",
    detail:
      connectionHealth(c, now) === "reauth"
        ? `${c.institution_name} needs you to sign in again`
        : `${c.institution_name} isn't syncing`,
  }));

  for (const sync of syncs) {
    if (!sync.last_error) continue;
    // A broken connection fails its sync too. One alert is enough
    if (broken.some((c) => c.connection_type === SYNC_CONNECTION[sync.sync_type])) continue;
    const text = `The last ${SYNC_NAMES[sync.sync_type]} sync failed`;
    alerts.push({
      type: "connection",
      key: `connection:sync:${sync.sync_type}`,
      repeatDays: CONNECTION_REPEAT_DAYS,
      plain: text,
      detail: text,
    });
  }
  return alerts;
}

/** Logged connection problems that are fixed. Forgetting them lets a new failure alert right away. */
export function fixedConnectionKeys(sent: SentLog, current: Alert[]): string[] {
  const stillBroken = new Set(current.map((a) => a.key));
  return [...sent.keys()].filter((key) => key.startsWith("connection:") && !stillBroken.has(key));
}

// ---- Retirement balance ----

export interface ManualAccount {
  name: string;
  /** Date of its newest balance, or null if it has none */
  lastRecorded: string | null;
}

/** One alert per account Plaid can't read whose month-end balance is missing. */
export function retirementAlerts(accounts: ManualAccount[], today: string): Alert[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  // A balance dated the last day of the month or the 1st both mean "month end"
  const monthEnd = addDays(monthStart, -1);
  const month = monthName(monthEnd.slice(0, 7));
  return accounts
    .filter((a) => !a.lastRecorded || a.lastRecorded < monthEnd)
    .map((a) => ({
      type: "retirement",
      key: `retirement:${a.name}:${monthEnd.slice(0, 7)}`,
      repeatDays: 3,
      plain: `Add your ${a.name} balance for the end of ${month}`,
      detail: `Add your ${a.name} balance for the end of ${month}`,
    }));
}

// ---- What to send ----

/** Alerts that are switched on and weren't sent already */
export function dueAlerts(alerts: Alert[], settings: NotificationSettings, sent: SentLog, now: Date): Alert[] {
  return alerts.filter((a) => {
    if (!settings[a.type]) return false;
    const last = sent.get(a.key);
    if (!last) return true;
    if (a.repeatDays === undefined) return false;
    // Whole days with a few hours to spare: the job doesn't start at the same minute each day
    return now.getTime() - last.getTime() >= a.repeatDays * DAY_MS - 6 * 3_600_000;
  });
}

const MESSAGES: Record<AlertType, { title: string; url: string }> = {
  new_records: { title: "New transactions", url: "/transactions" },
  budget: { title: "Budget", url: "/budget" },
  subscription: { title: "Subscription due", url: "/subscriptions" },
  suspicious: { title: "Check a transaction", url: "/transactions" },
  connection: { title: "Sync problem", url: "/connections" },
  retirement: { title: "Balance reminder", url: "/add-balance" },
};

/** Where the Send Test notification goes */
export const TEST_PATH = "/settings/notifications";

/** Every page a notification can open */
export const NOTIFICATION_PATHS: readonly string[] = [...Object.values(MESSAGES).map((m) => m.url), TEST_PATH];

/** Lines shown before "and N more" */
const MAX_LINES = 4;

/** One notification per kind of alert, so five alerts don't buzz five times. */
export function buildMessages(alerts: Alert[], showDetails: boolean): { message: PushMessage; alerts: Alert[] }[] {
  return ALERT_TYPES.flatMap(({ value: type }) => {
    const group = alerts.filter((a) => a.type === type);
    if (group.length === 0) return [];
    // Without details, several alerts can read the same
    const lines = [...new Set(group.map((a) => (showDetails ? a.detail : a.plain)))];
    const extra = lines.length - MAX_LINES;
    const body = [...lines.slice(0, MAX_LINES), ...(extra > 0 ? [`and ${extra} more`] : [])].join("\n");
    return [{ message: { ...MESSAGES[type], body, tag: type }, alerts: group }];
  });
}
