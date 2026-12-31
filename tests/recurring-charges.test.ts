import { describe, expect, it } from "vitest";
import {
  applyExclusions,
  cadenceLabel,
  detectRecurringCharges,
  chargeTransactionIds,
  vendorKey,
  type RecurringInput,
} from "@/lib/recurring-charges";

const MONTHLY = { unit: "month", count: 1 };

let nextId = 1;
const row = (date: string, vendor: string | null, amount: number, over: Partial<RecurringInput> = {}): RecurringInput => ({
  transaction_id: nextId++,
  transaction_date: date,
  account_name: "Credit Card",
  transaction_type: "Expense",
  vendor_name: vendor,
  amount,
  category: "Subscriptions",
  check_number: null,
  notes: null,
  loan_id: null,
  loan_name: null,
  running_balance: null,
  pnl_override: null,
  pnl_flag: true,
  is_pending: false,
  ...over,
});

/** One charge per month on `day`, starting January 2026 */
const monthly = (vendor: string, amounts: number[], day = 12, startMonth = 1) =>
  amounts.map((a, i) => {
    const m = startMonth + i;
    const y = 2026 + Math.floor((m - 1) / 12);
    const mm = String(((m - 1) % 12) + 1).padStart(2, "0");
    return row(`${y}-${mm}-${String(day).padStart(2, "0")}`, vendor, a);
  });

describe("detectRecurringCharges", () => {
  it("finds a monthly subscription and projects the next charge", () => {
    const { charges, activeCount, monthlyTotal, annualTotal } = detectRecurringCharges(
      monthly("Spotify", [-11.99, -11.99, -11.99, -11.99]),
      "2026-04-20"
    );
    expect(charges).toHaveLength(1);
    const c = charges[0];
    expect(c.cadence).toEqual(MONTHLY);
    expect(c.lastAmount).toBe(11.99);
    expect(c.monthlyCost).toBe(11.99);
    expect(c.nextExpectedDate).toBe("2026-05-12");
    expect(c.status).toBe("active");
    expect(c.priceChange).toBeNull();
    expect(activeCount).toBe(1);
    expect(monthlyTotal).toBe(11.99);
    expect(annualTotal).toBe(143.88);
  });

  it("tolerates posting dates that drift a few days", () => {
    const rows = [
      row("2026-01-31", "LOCAL GYM", -39.99),
      row("2026-02-28", "LOCAL GYM", -39.99),
      row("2026-03-31", "LOCAL GYM", -39.99),
      row("2026-05-01", "LOCAL GYM", -39.99),
    ];
    expect(detectRecurringCharges(rows, "2026-05-02").charges[0]?.cadence).toEqual(MONTHLY);
  });

  it("projects by calendar month, held to the month's last day", () => {
    const rows = [
      row("2025-11-30", "Rent Insurance", -12),
      row("2025-12-31", "Rent Insurance", -12),
      row("2026-01-31", "Rent Insurance", -12),
    ];
    expect(detectRecurringCharges(rows, "2026-02-01").charges[0].nextExpectedDate).toBe("2026-02-28");
  });

  it("calls out a price increase at the current price", () => {
    const { charges, priceIncreases } = detectRecurringCharges(
      monthly("NETFLIX.COM", [-15.49, -15.49, -15.49, -17.99, -17.99]),
      "2026-05-15"
    );
    expect(charges[0].priceChange).toEqual({ from: 15.49, to: 17.99, date: "2026-04-12" });
    expect(priceIncreases.map((c) => c.vendor)).toEqual(["NETFLIX.COM"]);
  });

  it("reports a price drop but doesn't list it as an increase", () => {
    const { charges, priceIncreases } = detectRecurringCharges(
      monthly("Phone", [-60, -60, -60, -45, -45, -45, -45, -45]),
      "2026-08-15"
    );
    expect(charges[0].priceChange).toMatchObject({ from: 60, to: 45 });
    expect(priceIncreases).toEqual([]);
  });

  it("ignores cents-level drift as a price change", () => {
    const { charges } = detectRecurringCharges(monthly("Cloud", [-9.99, -10.01, -9.99, -10.0]), "2026-04-13");
    expect(charges[0].priceChange).toBeNull();
  });

  it("marks a subscription that stopped as lapsed and leaves it out of the totals", () => {
    const { charges, activeCount, monthlyTotal } = detectRecurringCharges(
      [...monthly("Hulu", [-7.99, -7.99, -7.99]), ...monthly("Spotify", [-11.99, -11.99, -11.99, -11.99, -11.99, -11.99])],
      "2026-06-20"
    );
    const hulu = charges.find((c) => c.vendor === "Hulu")!;
    expect(hulu.status).toBe("lapsed");
    expect(activeCount).toBe(1);
    expect(monthlyTotal).toBe(11.99);
    // Active charges sort first
    expect(charges.map((c) => c.vendor)).toEqual(["Spotify", "Hulu"]);
  });

  it("gives a late charge some grace before calling it lapsed", () => {
    const rows = monthly("Gym", [-30, -30, -30]); // next expected 2026-04-12
    expect(detectRecurringCharges(rows, "2026-04-18").charges[0].status).toBe("active");
    expect(detectRecurringCharges(rows, "2026-04-25").charges[0].status).toBe("lapsed");
  });

  it("accepts a yearly charge with only two payments at the same price", () => {
    const rows = [row("2025-02-14", "Amazon Prime", -139), row("2026-02-14", "Amazon Prime", -139)];
    const c = detectRecurringCharges(rows, "2026-03-01").charges[0];
    expect(c.cadence).toEqual({ unit: "month", count: 12 });
    expect(c.monthlyCost).toBeCloseTo(139 / 12, 1);
    expect(c.annualCost).toBeCloseTo(139, 0);
  });

  it("needs three payments for anything more frequent than yearly", () => {
    expect(detectRecurringCharges(monthly("Spotify", [-11.99, -11.99]), "2026-02-20").charges).toEqual([]);
  });

  it("rejects two yearly payments at different prices", () => {
    const rows = [row("2025-02-14", "Shop", -40), row("2026-02-14", "Shop", -95)];
    expect(detectRecurringCharges(rows, "2026-03-01").charges).toEqual([]);
  });

  it("skips a regular visit with a different total each time", () => {
    expect(
      detectRecurringCharges(monthly("Generic Bar", [-112.5, -95.75, -125.5, -108.25, -88.1]), "2026-05-20").charges
    ).toEqual([]);
  });

  it("skips charges at irregular intervals", () => {
    const rows = [
      row("2026-01-02", "Netflix", -15),
      row("2026-01-09", "Netflix", -15),
      row("2026-03-20", "Netflix", -15),
      row("2026-03-25", "Netflix", -15),
    ];
    expect(detectRecurringCharges(rows, "2026-04-01").charges).toEqual([]);
  });

  it("only looks at P&L expenses with a vendor", () => {
    const rows = [
      ...monthly("Transfer", [-500, -500, -500]).map((r) => ({ ...r, pnl_flag: false })),
      ...monthly("Salary", [3000, 3000, 3000]),
      ...monthly("", [-10, -10, -10]),
      row("2026-01-05", null, -10),
      row("2026-02-05", null, -10),
      row("2026-03-05", null, -10),
    ];
    expect(detectRecurringCharges(rows, "2026-03-20").charges).toEqual([]);
  });

  it("groups vendor spellings that differ only in case and spacing, showing the newest", () => {
    const rows = [
      row("2026-01-03", "spotify  usa", -11.99, { category: "Entertainment" }),
      row("2026-02-03", "SPOTIFY USA", -11.99),
      row("2026-03-03", "Spotify USA", -11.99, { category: "Subscriptions" }),
    ];
    const { charges } = detectRecurringCharges(rows, "2026-03-10");
    expect(charges).toHaveLength(1);
    expect(charges[0].vendor).toBe("Spotify USA");
    expect(charges[0].category).toBe("Subscriptions");
    expect(vendorKey("  Spotify   USA ")).toBe("spotify usa");
  });

  it("combines same-day charges from one vendor and accepts unsorted input", () => {
    const rows = [
      row("2026-03-01", "Storage", -2),
      row("2026-01-01", "Storage", -1),
      row("2026-01-01", "Storage", -1),
      row("2026-02-01", "Storage", -2),
    ];
    const c = detectRecurringCharges(rows, "2026-03-05").charges[0];
    expect(c.charges.map(({ date, amount }) => ({ date, amount }))).toEqual([
      { date: "2026-01-01", amount: 2 },
      { date: "2026-02-01", amount: 2 },
      { date: "2026-03-01", amount: 2 },
    ]);
    // Both January transactions stay on the merged charge for the drill-down
    expect(c.charges[0].transactions.map((t) => t.amount)).toEqual([-1, -1]);
  });

  it("finds a subscription among one-off purchases from the same vendor", () => {
    const rows = [
      ...monthly("Game Store", [-7.25, -7.25, -7.25, -7.25, -7.25], 1, 8),
      row("2026-08-18", "Game Store", -4.25),
      row("2026-12-15", "Game Store", -12.8),
    ];
    const { charges } = detectRecurringCharges(rows, "2026-12-20");
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ cadence: MONTHLY, lastAmount: 7.25, status: "active", priceChange: null });
    expect(charges[0].charges).toHaveLength(5);
  });

  it("lists two plans billed by one vendor separately", () => {
    const rows = [...monthly("Apple", [-2.99, -2.99, -2.99, -2.99], 5), ...monthly("Apple", [-9.99, -9.99, -9.99, -9.99], 20)];
    const { charges, monthlyTotal } = detectRecurringCharges(rows, "2026-04-25");
    expect(charges.map((c) => c.lastAmount)).toEqual([9.99, 2.99]);
    expect(new Set(charges.map((c) => c.id)).size).toBe(2);
    expect(monthlyTotal).toBe(12.98);
  });

  it("detects weekly and quarterly cadences and spreads cost by month", () => {
    const weekly = ["2026-03-02", "2026-03-09", "2026-03-16", "2026-03-23"].map((d) => row(d, "Meal Kit", -70));
    const quarterly = ["2025-07-15", "2025-10-15", "2026-01-15"].map((d) => row(d, "Water", -90));
    const { charges } = detectRecurringCharges([...weekly, ...quarterly], "2026-03-25");
    const byVendor = Object.fromEntries(charges.map((c) => [c.vendor, c]));
    expect(byVendor["Meal Kit"].cadence).toEqual({ unit: "week", count: 1 });
    expect(byVendor["Meal Kit"].monthlyCost).toBeCloseTo((70 * 30.4375) / 7, 2);
    expect(byVendor["Water"].cadence).toEqual({ unit: "month", count: 3 });
    expect(byVendor["Water"].monthlyCost).toBe(30);
  });
});

describe("price change and cost edge cases", () => {
  it("doesn't call ordinary variation on a usage-based bill a price change", () => {
    const { charges, priceIncreases } = detectRecurringCharges(
      monthly("Water Co", [-40.0, -40.8, -41.5, -42.3]),
      "2026-04-20"
    );
    expect(charges[0].priceChange).toBeNull();
    expect(priceIncreases).toEqual([]);
  });

  it("works out the yearly cost from the charge, not a rounded monthly figure", () => {
    const rows = [row("2025-03-01", "Domain", -99.99), row("2026-03-01", "Domain", -99.99)];
    expect(detectRecurringCharges(rows, "2026-03-05").charges[0].annualCost).toBe(99.99);
  });
});

describe("utilities", () => {
  const electric = { category: "RENT_AND_UTILITIES", notes: "RENT_AND_UTILITIES_GAS_AND_ELECTRICITY" };
  // Paid by hand: gaps of 49, 13 and 33 days, and never the same amount
  const bills = (over: Partial<RecurringInput> = electric) => [
    row("2026-03-05", "Electric Co", -55, over),
    row("2026-04-23", "Electric Co", -95, over),
    row("2026-05-06", "Electric Co", -80, over),
    row("2026-06-08", "Electric Co", -50, over),
  ];

  it("lists a utility whose amounts and payment dates vary, at its average cost", () => {
    const { charges, monthlyTotal, annualTotal, priceIncreases } = detectRecurringCharges(bills(), "2026-06-28");
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({
      cadence: MONTHLY,
      lastAmount: 50,
      nextExpectedDate: "2026-07-08",
      status: "active",
      varies: true,
      priceChange: null,
    });
    expect(monthlyTotal).toBe(70);
    expect(annualTotal).toBe(840);
    expect(priceIncreases).toEqual([]);
  });

  it("ignores $0 rows", () => {
    const rows = [...bills(), row("2026-03-06", "Electric Co", 0, electric)];
    expect(detectRecurringCharges(rows, "2026-06-28").charges[0].charges).toHaveLength(4);
  });

  it("still counts after the bill is moved to another category, or with the app's Utilities category", () => {
    expect(detectRecurringCharges(bills({ ...electric, category: "Subscriptions" }), "2026-06-28").activeCount).toBe(1);
    expect(detectRecurringCharges(bills({ category: "Utilities" }), "2026-06-28").activeCount).toBe(1);
  });

  it("doesn't loosen the rules for rent or a row with no detail", () => {
    const rent = { category: "RENT_AND_UTILITIES", notes: "RENT_AND_UTILITIES_RENT" };
    expect(detectRecurringCharges(bills(rent), "2026-06-28").charges).toEqual([]);
    expect(detectRecurringCharges(bills({ ...rent, notes: null }), "2026-06-28").charges).toEqual([]);
  });

  it("needs three bills", () => {
    expect(detectRecurringCharges(bills().slice(0, 2), "2026-04-28").charges).toEqual([]);
  });

  it("averages only the last year of bills", () => {
    const rows = [...monthly("Water", [-500, -20, -40, -20, -40, -20, -40, -20, -40, -20, -40, -20, -40])].map((r) => ({
      ...r,
      ...electric,
    }));
    expect(detectRecurringCharges(rows, "2027-01-20").charges[0].monthlyCost).toBe(30);
  });

  it("allows a late payment, then shows as stopped after a missed cycle", () => {
    expect(detectRecurringCharges(bills(), "2026-08-03").charges[0].status).toBe("active");
    expect(detectRecurringCharges(bills(), "2026-08-17").charges[0].status).toBe("lapsed");
  });

  it("treats a fixed-price utility like any other subscription", () => {
    const rows = monthly("Internet", [-60, -60, -60, -65, -65]).map((r) => ({
      ...r,
      category: "RENT_AND_UTILITIES",
      notes: "RENT_AND_UTILITIES_INTERNET_AND_CABLE",
    }));
    const { charges, priceIncreases } = detectRecurringCharges(rows, "2026-05-20");
    expect(charges[0]).toMatchObject({ varies: false, monthlyCost: 65 });
    expect(priceIncreases).toHaveLength(1);
  });
});

describe("schedules of any number of months", () => {
  it("finds a charge every 5 months from two payments at one price", () => {
    const rows = [row("2026-03-10", "Contact Lenses", -150), row("2026-08-10", "Contact Lenses", -150)];
    const c = detectRecurringCharges(rows, "2026-08-15").charges[0];
    expect(c.cadence).toEqual({ unit: "month", count: 5 });
    expect(cadenceLabel(c.cadence)).toBe("Every 5 months");
    expect(c.nextExpectedDate).toBe("2027-01-10");
    expect(c.monthlyCost).toBe(30);
    expect(c.annualCost).toBe(360);
  });

  it("finds every 5 months across several payments that drift a few days", () => {
    const rows = ["2025-03-02", "2025-08-05", "2026-01-03", "2026-06-08"].map((d) => row(d, "Contact Lenses", -150));
    expect(detectRecurringCharges(rows, "2026-07-01").charges[0].cadence).toEqual({ unit: "month", count: 5 });
  });

  it("doesn't find a long schedule from two payments at different prices", () => {
    const rows = [row("2026-01-10", "Shop", -175), row("2026-06-10", "Shop", -120)];
    expect(detectRecurringCharges(rows, "2026-06-15").charges).toEqual([]);
  });

  it("still needs three payments for schedules under 4 months", () => {
    const rows = [row("2026-01-10", "Shop", -50), row("2026-04-10", "Shop", -50)];
    expect(detectRecurringCharges(rows, "2026-04-15").charges).toEqual([]);
  });

  it("rejects gaps between the month bands", () => {
    const rows = ["2026-01-01", "2026-02-15", "2026-04-01", "2026-05-16"].map((d) => row(d, "Shop", -20));
    expect(detectRecurringCharges(rows, "2026-05-20").charges).toEqual([]);
  });

  it("labels schedules in plain words", () => {
    expect(cadenceLabel({ unit: "week", count: 1 })).toBe("Weekly");
    expect(cadenceLabel({ unit: "week", count: 2 })).toBe("Every 2 weeks");
    expect(cadenceLabel({ unit: "month", count: 1 })).toBe("Monthly");
    expect(cadenceLabel({ unit: "month", count: 3 })).toBe("Quarterly");
    expect(cadenceLabel({ unit: "month", count: 7 })).toBe("Every 7 months");
    expect(cadenceLabel({ unit: "month", count: 12 })).toBe("Yearly");
  });
});

describe("charged account", () => {
  it("shows the account on the most recent charge and keeps each charge's account", () => {
    const rows = [
      row("2026-01-12", "Netflix", -15.49, { account_name: "Main Checking" }),
      row("2026-02-12", "Netflix", -15.49, { account_name: "Main Checking" }),
      row("2026-03-12", "Netflix", -15.49, { account_name: "Rewards Card" }),
    ];
    const c = detectRecurringCharges(rows, "2026-03-20").charges[0];
    expect(c.account).toBe("Rewards Card");
    expect(c.charges.map((ch) => ch.account)).toEqual(["Main Checking", "Main Checking", "Rewards Card"]);
  });
});

describe("charge history", () => {
  it("keeps each charge's transaction, pending flag included", () => {
    const rows = [...monthly("Spotify", [-11.99, -11.99]), row("2026-03-12", "Spotify", -11.99, { is_pending: true })];
    const c = detectRecurringCharges(rows, "2026-03-13").charges[0];
    expect(c.charges.map((ch) => ch.transactions[0].is_pending)).toEqual([false, false, true]);
    expect(c.charges.flatMap((ch) => ch.transactions)).toHaveLength(3);
  });
});

describe("not a subscription flags", () => {
  const AS_OF = "2026-12-20";
  const split = (rows: RecurringInput[], ids: number[], asOf = AS_OF) =>
    applyExclusions(detectRecurringCharges(rows, asOf).charges, rows, ids);
  const flag = (rows: RecurringInput[], vendor: string, asOf = AS_OF) =>
    chargeTransactionIds(detectRecurringCharges(rows, asOf).charges.find((c) => c.vendor === vendor)!);

  const game = monthly("Game Shop", [-7.25, -7.25, -7.25, -7.25, -7.25], 1, 8);
  const spotify = monthly("Spotify", [-11.99, -11.99, -12.99, -12.99], 12, 9);

  it("changes nothing when there are no flags", () => {
    const rows = [...game, ...spotify];
    const { notSubscriptions, ...summary } = split(rows, []);
    expect(summary).toEqual(detectRecurringCharges(rows, AS_OF));
    expect(notSubscriptions).toEqual([]);
  });

  it("moves a flagged charge out of the list, totals and price increases", () => {
    const rows = [...game, ...spotify];
    const ids = flag(rows, "Spotify");
    const result = split(rows, ids);
    expect(result.charges.map((c) => c.vendor)).toEqual(["Game Shop"]);
    expect(result.activeCount).toBe(1);
    expect(result.monthlyTotal).toBe(7.25);
    expect(result.priceIncreases).toEqual([]);
    expect(result.notSubscriptions).toMatchObject([
      { vendor: "Spotify", cadence: MONTHLY, lastAmount: 12.99, flaggedIds: ids },
    ]);
  });

  it("holds after a price rise and then one-off purchases that split the history by price", () => {
    const before = monthly("Game Shop", [-7.25, -7.25, -7.25, -7.25, -7.25, -7.25, -9.99, -9.99, -9.99], 1);
    const ids = flag(before, "Game Shop", "2026-09-05");
    expect(ids).toHaveLength(9);

    const after = [...before, row("2026-09-04", "Game Shop", -20), row("2026-09-09", "Game Shop", -33), row("2026-09-13", "Game Shop", -54)];
    expect(detectRecurringCharges(after, "2026-09-15").charges.map((c) => c.lastAmount)).toContain(9.99);
    const result = split(after, ids, "2026-09-15");
    expect(result.charges).toEqual([]);
    expect(result.notSubscriptions.flatMap((n) => n.flaggedIds).sort()).toEqual([...ids].sort());
  });

  it("restores a flag on a pending transaction the toggle hides", () => {
    const rows = [...game.slice(0, 4), { ...game[4], is_pending: true }];
    const ids = flag(rows, "Game Shop"); // flagged with pending included
    const visible = rows.filter((r) => !r.is_pending);
    const result = applyExclusions(detectRecurringCharges(visible, AS_OF).charges, rows, ids);
    expect(result.charges).toEqual([]);
    expect(result.notSubscriptions).toHaveLength(1);
    expect([...result.notSubscriptions[0].flaggedIds].sort()).toEqual([...ids].sort());
  });

  it("shows the posted amount when the hidden pending charge was what made it regular", () => {
    const rows = [...game.slice(0, 2), { ...game[2], amount: -7.79, is_pending: true }];
    const ids = flag(rows, "Game Shop", "2026-10-05");
    const visible = rows.filter((r) => !r.is_pending);
    const { notSubscriptions } = applyExclusions(detectRecurringCharges(visible, "2026-10-05").charges, rows, ids);
    expect(notSubscriptions).toMatchObject([{ cadence: null, lastAmount: 7.25, lastDate: "2026-09-01" }]);
    expect([...notSubscriptions[0].flaggedIds].sort()).toEqual([...ids].sort());
  });

  it("holds when one transaction is taken out of the charge, and restores it too", () => {
    const ids = flag(game, "Game Shop");
    const edited = game.map((r, i) => (i === 4 ? { ...r, pnl_flag: false } : r));
    const result = split(edited, ids);
    expect(result.charges).toEqual([]);
    expect(result.notSubscriptions).toHaveLength(1);
    expect(result.notSubscriptions[0].flaggedIds.sort()).toEqual([...ids].sort());
  });

  it("holds after a vendor rename and a new charge", () => {
    const ids = flag(game, "Game Shop");
    const later = [...game.map((r) => ({ ...r, vendor_name: "Arcade" })), row("2027-01-01", "Arcade", -7.25)];
    const result = split(later, ids, "2027-01-05");
    expect(result.charges).toEqual([]);
    expect(result.notSubscriptions.map((n) => n.vendor)).toEqual(["Arcade"]);
  });

  it("keeps another subscription from the same vendor", () => {
    const rows = [...monthly("Apple", [-2.99, -2.99, -2.99, -2.99], 5, 9), ...monthly("Apple", [-9.99, -9.99, -9.99, -9.99], 15, 9)];
    const small = detectRecurringCharges(rows, AS_OF).charges.find((c) => c.lastAmount === 2.99)!;
    const result = split(rows, chargeTransactionIds(small));
    expect(result.charges.map((c) => c.lastAmount)).toEqual([9.99]);
    expect(result.notSubscriptions.map((n) => n.lastAmount)).toEqual([2.99]);
  });

  it("still lists a flag whose purchase stopped being regular, so it can be removed", () => {
    const rows = [row("2026-01-02", "Game Shop", -7.25), row("2026-01-09", "Game Shop", -7.25), ...spotify];
    const ids = [rows[1].transaction_id, rows[0].transaction_id];
    const result = split(rows, ids);
    expect(result.charges.map((c) => c.vendor)).toEqual(["Spotify"]);
    expect(result.notSubscriptions).toMatchObject([{ vendor: "Game Shop", cadence: null, lastAmount: 7.25, flaggedIds: ids }]);
  });
});
