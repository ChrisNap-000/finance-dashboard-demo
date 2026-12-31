import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PlaidConnection } from "@/lib/connection-health";
import type { SyncStatusRow } from "@/lib/data-freshness";
import {
  ALERT_TYPES,
  DEFAULT_SETTINGS,
  addDays,
  budgetAlerts,
  budgetMonths,
  buildMessages,
  connectionAlerts,
  dueAlerts,
  fixedConnectionKeys,
  localToday,
  newRecordAlerts,
  newRecordsSince,
  retirementAlerts,
  subscriptionAlerts,
  suspiciousAlerts,
  type Alert,
  type CheckedTransaction,
} from "@/lib/notifications";
import { detectRecurringCharges, type RecurringInput } from "@/lib/recurring-charges";

const NOW = new Date("2026-12-30T13:05:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const connection = (over: Partial<PlaidConnection> = {}): PlaidConnection => ({
  id: 3,
  institution_name: "Example Bank",
  connection_type: "bank",
  status: "active",
  inserted_at: daysAgo(100).toISOString(),
  last_synced_at: daysAgo(0.2).toISOString(),
  last_error_code: null,
  last_error_message: null,
  last_error_at: null,
  ...over,
});
const sync = (over: Partial<SyncStatusRow> = {}): SyncStatusRow => ({
  sync_type: "transactions",
  last_attempt_at: daysAgo(0.2).toISOString(),
  last_success_at: null,
  last_error: "write failed",
  ...over,
});
const alert = (over: Partial<Alert> = {}): Alert => ({
  type: "connection",
  key: "connection:3",
  plain: "plain",
  detail: "detail",
  ...over,
});

describe("dates", () => {
  it("uses Eastern time in summer and winter", () => {
    expect(localToday(new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30");
    expect(localToday(new Date("2026-07-01T04:30:00Z"))).toBe("2026-07-01");
    expect(localToday(new Date("2026-12-31T04:30:00Z"))).toBe("2026-12-30");
    expect(localToday(new Date("2026-12-31T05:30:00Z"))).toBe("2026-12-31");
  });

  it("adds days across a year and a leap day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
});

describe("new records", () => {
  it("counts from the last summary, or a day ago, and at most a week", () => {
    expect(newRecordsSince(new Map(), NOW)).toEqual(daysAgo(1));
    expect(newRecordsSince(new Map([["new_records", daysAgo(3)]]), NOW)).toEqual(daysAgo(3));
    expect(newRecordsSince(new Map([["new_records", daysAgo(60)]]), NOW)).toEqual(daysAgo(7));
  });

  it("says nothing when nothing was added", () => {
    expect(newRecordAlerts({ bank: 0, investment: 0 })).toEqual([]);
  });

  it("sums up both kinds", () => {
    expect(newRecordAlerts({ bank: 1, investment: 0 })[0].plain).toBe("1 new transaction");
    expect(newRecordAlerts({ bank: 6, investment: 2 })[0].plain).toBe(
      "6 new transactions and 2 new investment transactions"
    );
  });
});

describe("budgetAlerts", () => {
  const keys = (spent: number, budget_amount: number | null = 500, sent = new Map<string, Date>()) =>
    budgetAlerts([{ category: "Dining", budget_amount, spent }], "2026-12", "2026-12-30", sent).map((a) => a.key);

  it("alerts at 80% and over 100%, like the Budget tab", () => {
    expect(keys(399.99)).toEqual([]);
    expect(keys(400)).toEqual(["budget:2026-12:warn:Dining"]);
    expect(keys(500)).toEqual(["budget:2026-12:warn:Dining"]);
    expect(keys(500.01)).toEqual(["budget:2026-12:over:Dining"]);
  });

  it("ignores categories without a budget", () => {
    expect(keys(900, null)).toEqual([]);
    expect(keys(900, 0)).toEqual([]);
  });

  it("doesn't go back to a warning after a refund", () => {
    expect(keys(450, 500, new Map([["budget:2026-12:over:Dining", NOW]]))).toEqual([]);
    expect(keys(450, 500, new Map([["budget:2026-11:over:Dining", NOW]]))).toHaveLength(1);
  });

  it("shows amounts only in the detail", () => {
    const [a] = budgetAlerts([{ category: "Dining", budget_amount: 500, spent: 520 }], "2026-12", "2026-12-30", new Map());
    expect(a.plain).toBe("Dining is over budget");
    expect(a.detail).toBe("Dining is over budget: $520.00 of $500.00");
  });

  it("still checks last month while its purchases post", () => {
    expect(budgetMonths("2027-01-05")).toEqual(["2026-12", "2027-01"]);
    expect(budgetMonths("2027-01-06")).toEqual(["2027-01"]);
    const late = (spent: number, sent = new Map<string, Date>()) =>
      budgetAlerts([{ category: "Dining", budget_amount: 500, spent }], "2026-12", "2027-01-02", sent);
    expect(late(550)[0]).toMatchObject({ key: "budget:2026-12:over:Dining", plain: "Dining went over budget in December" });
    expect(late(450)).toEqual([]);
    expect(dueAlerts(late(550), DEFAULT_SETTINGS, new Map([["budget:2026-12:over:Dining", NOW]]), NOW)).toEqual([]);
  });
});

let nextId = 1;
const spend = (date: string, vendor: string, amount: number, over: Partial<RecurringInput> = {}) => ({
  transaction_id: nextId++,
  transaction_date: date,
  account_name: "Rewards Card",
  transaction_type: "Expense",
  vendor_name: vendor,
  amount: -amount,
  category: "Shopping",
  check_number: null,
  notes: null,
  loan_id: null,
  loan_name: null,
  running_balance: null,
  pnl_override: null,
  pnl_flag: true,
  is_pending: false,
  // Added the day after, so only the last days of December are new
  inserted_at: `${addDays(date, 1)}T07:00:00Z`,
  ...over,
});
const netflix = ["2026-09-30", "2026-10-30", "2026-11-30"].map((d) => spend(d, "Netflix", 15.49));

describe("subscriptionAlerts", () => {
  const { charges } = detectRecurringCharges(netflix, "2026-12-29"); // next expected 2026-12-30

  it("tells you one day before, not two", () => {
    expect(subscriptionAlerts(charges, "2026-12-28")).toEqual([]);
    const [a] = subscriptionAlerts(charges, "2026-12-29");
    expect(a.plain).toBe("A subscription is due tomorrow");
    expect(a.detail).toBe("Netflix is due tomorrow, last charge $15.49");
  });

  it("catches up on the day itself under the same key, so it isn't sent twice", () => {
    const [before] = subscriptionAlerts(charges, "2026-12-29");
    const [sameDay] = subscriptionAlerts(charges, "2026-12-30");
    expect(sameDay.detail).toContain("due today");
    expect(sameDay.key).toBe(before.key);
    expect(subscriptionAlerts(charges, "2026-12-31")).toEqual([]);
  });

  it("skips one that was already charged or has stopped", () => {
    const paid = detectRecurringCharges([...netflix, spend("2026-12-29", "Netflix", 15.49, { is_pending: true })], "2026-12-29");
    expect(subscriptionAlerts(paid.charges, "2026-12-29")).toEqual([]);
    expect(subscriptionAlerts(charges.map((c) => ({ ...c, status: "lapsed" as const })), "2026-12-29")).toEqual([]);
  });
});

describe("suspiciousAlerts", () => {
  const details = (rows: CheckedTransaction[], charges = detectRecurringCharges([], "2026-12-30").charges) =>
    suspiciousAlerts(rows, charges, NOW).map((a) => a.detail);
  const usual = ["2026-10-02", "2026-11-09", "2026-12-01"].map((d) => spend(d, "Shell", 40));

  it("flags a first charge over $200 only", () => {
    expect(details([spend("2026-12-29", "Best Buy", 200)])).toEqual([]);
    expect(details([spend("2026-12-29", "Best Buy", 450)])).toEqual(["Best Buy, $450.00: first charge from this vendor"]);
  });

  it("flags 3 times the usual amount, once there is a usual amount", () => {
    expect(details([...usual, spend("2026-12-29", "SHELL ", 119)])).toEqual([]);
    expect(details([...usual, spend("2026-12-29", "SHELL ", 120)])).toEqual(["SHELL, $120.00: usually about $40.00"]);
    expect(details([usual[0], spend("2026-12-29", "Shell", 400)])).toEqual([]);
    const coffee = ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => spend(d, "Cafe", 4));
    expect(details([...coffee, spend("2026-12-29", "Cafe", 13)])).toEqual([]);
  });

  it("flags the second of two equal charges in a day, once", () => {
    const twice = [spend("2026-12-29", "Uber", 18), spend("2026-12-29", "Uber", 18), spend("2026-12-28", "Uber", 18)];
    expect(details(twice)).toEqual(["Uber, $18.00: charged more than once that day"]);
  });

  it("skips old rows, transfers and income", () => {
    expect(details([spend("2026-12-20", "Best Buy", 450)])).toEqual([]);
    expect(details([spend("2026-12-29", "Card Payment", 900, { pnl_flag: false })])).toEqual([]);
    expect(details([spend("2026-12-29", "Employer", -2000)])).toEqual([]);
  });

  it("skips a known subscription, unless it charges twice in a day", () => {
    const yearly = [spend("2025-12-29", "Insurance", 900), spend("2026-12-29", "Insurance", 900)];
    const monthly = ["2026-09-29", "2026-10-29", "2026-11-29", "2026-12-29"].map((d) => spend(d, "Netflix", 15.49));
    const check = (rows: ReturnType<typeof spend>[]) => {
      const { charges } = detectRecurringCharges(rows, "2026-12-30");
      expect(charges).toHaveLength(1);
      return details(rows, charges);
    };
    expect(check(yearly)).toEqual([]);
    expect(check(monthly)).toEqual([]);
    expect(check([...monthly, spend("2026-12-29", "Netflix", 15.49)])).toEqual([
      "Netflix, $15.49: charged more than once that day",
    ]);
  });

  it("keeps the vendor and amount out of the plain text", () => {
    expect(suspiciousAlerts([spend("2026-12-29", "Best Buy", 450)], [], NOW)[0].plain).toBe("A transaction looks unusual");
  });
});

describe("connectionAlerts", () => {
  it("stays quiet when all is well, or the bank was disconnected on purpose", () => {
    const off = connection({ status: "disconnected", last_error_code: "ITEM_LOGIN_REQUIRED" });
    expect(connectionAlerts([connection(), off], [sync({ last_error: null })], NOW)).toEqual([]);
  });

  it("names the bank only in the detail", () => {
    const [a] = connectionAlerts([connection({ last_error_code: "ITEM_LOGIN_REQUIRED" })], [], NOW);
    expect(a.detail).toBe("Example Bank needs you to sign in again");
    expect(a.plain).not.toContain("Example Bank");
  });

  it("reports a bank that quietly stopped syncing", () => {
    const [a] = connectionAlerts([connection({ last_synced_at: daysAgo(4).toISOString() })], [], NOW);
    expect(a.detail).toBe("Example Bank isn't syncing");
  });

  it("reports a failed sync once: not again for the connection that caused it", () => {
    const broken = connection({ last_error_code: "ITEM_LOGIN_REQUIRED" });
    expect(connectionAlerts([connection()], [sync()], NOW).map((a) => a.key)).toEqual(["connection:sync:transactions"]);
    expect(connectionAlerts([broken], [sync()], NOW).map((a) => a.key)).toEqual(["connection:3"]);
    expect(connectionAlerts([broken], [sync({ sync_type: "investment_balances" })], NOW)).toHaveLength(2);
  });

  it("forgets only the connections that are fixed", () => {
    const sent = new Map([
      ["connection:3", NOW],
      ["connection:4", NOW],
      ["new_records", NOW],
    ]);
    expect(fixedConnectionKeys(sent, [alert()])).toEqual(["connection:4"]);
  });
});

describe("retirementAlerts", () => {
  const due = (lastRecorded: string | null, today: string) => retirementAlerts([{ name: "Retirement", lastRecorded }], today);

  it("asks from the 1st until a month-end balance exists", () => {
    expect(due("2026-12-01", "2026-12-31")).toEqual([]);
    expect(due("2026-12-01", "2027-01-01")[0]).toMatchObject({
      key: "retirement:Retirement:2026-12",
      plain: "Add your Retirement balance for the end of December",
    });
    expect(due(null, "2027-01-15")).toHaveLength(1);
  });

  it("accepts a balance dated the last day of the month or later", () => {
    expect(due("2026-12-31", "2027-01-02")).toEqual([]);
    expect(due("2027-01-01", "2027-01-02")).toEqual([]);
  });
});

describe("dueAlerts", () => {
  const due = (a: Alert, sent = new Map<string, Date>(), settings = DEFAULT_SETTINGS) =>
    dueAlerts([a], settings, sent, NOW).length === 1;

  it("skips alerts that are switched off", () => {
    expect(due(alert())).toBe(true);
    expect(due(alert(), new Map(), { ...DEFAULT_SETTINGS, connection: false })).toBe(false);
  });

  it("sends once, or again after repeatDays", () => {
    const sent = (days: number) => new Map([["connection:3", daysAgo(days)]]);
    expect(due(alert(), sent(100))).toBe(false);
    expect(due(alert({ repeatDays: 7 }), sent(6))).toBe(false);
    // The job started 20 minutes later last week
    expect(due(alert({ repeatDays: 7 }), sent(6.98))).toBe(true);
    expect(due(alert({ repeatDays: 0 }), sent(0.01))).toBe(true);
  });
});

describe("buildMessages", () => {
  it("sends one message per kind, with details only when asked", () => {
    const group = [
      alert({ key: "connection:1", detail: "Example Bank isn't syncing" }),
      alert({ key: "connection:2", detail: "Northfield isn't syncing" }),
      alert({ type: "new_records", key: "new_records", plain: "2 new", detail: "2 new" }),
    ];
    const hidden = buildMessages(group, false);
    expect(hidden.map((m) => m.message.tag)).toEqual(["new_records", "connection"]);
    expect(hidden[1].message.body).toBe("plain");
    expect(hidden[1].alerts).toHaveLength(2);
    expect(buildMessages(group, true)[1].message.body).toBe("Example Bank isn't syncing\nNorthfield isn't syncing");
  });

  it("cuts a long list", () => {
    const many = Array.from({ length: 6 }, (_, i) => alert({ key: `connection:${i}`, detail: `Bank ${i}` }));
    expect(buildMessages(many, true)[0].message.body).toBe("Bank 0\nBank 1\nBank 2\nBank 3\nand 2 more");
  });
});

describe("the workflow", () => {
  it("runs after every sync and nothing else", () => {
    const folder = "workflow-examples/";
    const syncs = readdirSync(folder)
      .filter((file) => file.startsWith("sync-"))
      .map((file) => readFileSync(folder + file, "utf8").match(/^name: (.+?)\r?$/m)![1]);
    // A renamed sync would stop its notifications without an error
    const trigger = readFileSync(`${folder}send-notifications.yml`, "utf8").split("workflows:")[1].split("types:")[0];
    const names = [...trigger.matchAll(/- (.+?)\r?$/gm)].map((m) => m[1]);
    expect(names.sort()).toEqual(syncs.sort());
  });
});

describe("the database and service worker", () => {
  const table = readFileSync("sql/08_notifications.sql", "utf8")
    .split("CREATE TABLE IF NOT EXISTS notification_settings (")[1]
    .split(");")[0];

  it("has a column with the same default for every setting", () => {
    for (const [name, value] of Object.entries(DEFAULT_SETTINGS)) {
      expect(table).toMatch(new RegExp(`\\b${name}\\s+BOOLEAN NOT NULL DEFAULT ${String(value).toUpperCase()}`));
    }
    expect(Object.keys(DEFAULT_SETTINGS)).toEqual(expect.arrayContaining(ALERT_TYPES.map((t) => t.value)));
  });

  it("serves the service worker without signing in, and nothing that only looks like it", async () => {
    const { config } = await import("@/proxy");
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test("/sw.js")).toBe(false);
    for (const path of ["/dashboard", "/sw.json", "/api/sw.js", "/api/notifications/devices"]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });
});
