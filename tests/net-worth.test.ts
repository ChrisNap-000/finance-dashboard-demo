import { describe, expect, it } from "vitest";
import { buildNetWorthSeries, type NetWorthInput } from "@/lib/net-worth";

const tx = (account_id: number, transaction_date: string, amount: number, extra: { pending?: boolean; loan?: number } = {}) => ({
  account_id,
  transaction_date,
  amount,
  is_pending: extra.pending ?? false,
  loan_id: extra.loan ?? null,
});

const input: NetWorthInput = {
  accounts: [
    { account_id: 1, account_name: "Checking", account_type: "Checking" },
    { account_id: 2, account_name: "Savings", account_type: "Savings" },
    { account_id: 4, account_name: "Card", account_type: "Credit Card" },
    { account_id: 5, account_name: "Brokerage", account_type: "Investment" },
    { account_id: 7, account_name: "Retirement", account_type: "Investment" },
  ],
  seeds: [
    { account_id: 1, balance: 1_000, recorded_date: "2026-07-01" },
    { account_id: 2, balance: 500, recorded_date: "2026-08-15" },
    { account_id: 4, balance: -100, recorded_date: "2026-07-01" }, // card: owe $100
    { account_id: 5, balance: 10_000, recorded_date: "2026-07-01" },
    { account_id: 5, balance: 10_500, recorded_date: "2026-08-01" },
    { account_id: 5, balance: 11_000, recorded_date: "2026-09-01" },
    { account_id: 7, balance: 2_000, recorded_date: "2026-08-01" },
    { account_id: 7, balance: 2_100, recorded_date: "2026-09-01" },
  ],
  transactions: [
    tx(1, "2026-07-01", -50), // on the seed date: already in the seed balance
    tx(1, "2026-07-15", 2_000),
    tx(1, "2026-08-10", -300, { loan: 1 }),
    tx(1, "2026-09-03", -100, { pending: true }),
    // card: charge, payment, charge, charge, pending charge
    tx(4, "2026-07-20", -250),
    tx(4, "2026-08-05", 300),
    tx(4, "2026-08-20", -350),
    tx(4, "2026-09-02", -50),
    tx(4, "2026-09-04", -20, { pending: true }),
  ],
  loans: [
    { loan_id: 1, loan_name: "Car", balance: 5_000, is_active: true },
    { loan_id: 2, loan_name: "Paid off", balance: 1_000, is_active: false },
  ],
  // Holdings were first tracked Sep 1: $1,000 of Brokerage is cash
  holdings: [
    { account_id: 5, snapshot_date: "2026-09-01", value: 1_000, is_cash: true },
    { account_id: 5, snapshot_date: "2026-09-01", value: 10_000, is_cash: false },
  ],
  today: "2026-09-05",
  includePending: false,
};

describe("buildNetWorthSeries", () => {
  const result = buildNetWorthSeries(input);
  const { points } = result;
  const line = (i: number, name: string) => points[i].lines.find((l) => l.name === name);

  it("makes one point per month, ending today", () => {
    expect(points.map((p) => p.as_of)).toEqual(["2026-07-31", "2026-08-31", "2026-09-05"]);
    expect(points.map((p) => p.label)).toEqual(["Jul 2026", "Aug 2026", "Sep 2026"]);
  });

  it("values a month before holdings were tracked", () => {
    const [jul] = points;
    expect(jul.cash).toBe(3_000); // 1,000 + 2,000 (the seed-day -50 is already in the seed)
    expect(jul.investments).toBe(12_500); // Aug 1 snapshots = July month-end, cash not split
    expect(jul.brokerage_cash_split).toBe(false);
    expect(jul.investments_as_of).toBe("2026-08-01");
    // Card: owed 100 + 250 charge
    expect(line(0, "Card")).toEqual({ name: "Card", category: "debt", value: 350 });
    expect(jul.debt).toBe(5_350);
    expect(jul.net_worth).toBe(10_150);
    expect(jul.missing).toEqual(["Savings"]); // first balance is Aug 15
  });

  it("moves cash held in investment accounts into cash", () => {
    const aug = points[1];
    expect(line(1, "Brokerage")?.value).toBe(10_000);
    expect(line(1, "Brokerage (cash)")).toEqual({ name: "Brokerage (cash)", category: "cash", value: 1_000 });
    expect(line(1, "Retirement")?.value).toBe(2_100); // no holdings: not split
    expect(aug.cash).toBe(4_200); // 2,700 checking + 500 savings + 1,000 brokerage cash
    expect(aug.investments).toBe(12_100);
    expect(aug.brokerage_cash_split).toBe(true);
    expect(result.brokerage_cash_from).toBe("Aug 2026");
  });

  it("counts card payments and charges, and a loan payment against both cash and debt", () => {
    const aug = points[1];
    expect(line(1, "Card")?.value).toBe(400); // 350 - 300 payment + 350 charge
    expect(line(1, "Car")?.value).toBe(4_700);
    expect(aug.debt).toBe(5_100);
    expect(aug.net_worth).toBe(11_200);
    expect(line(1, "Paid off")).toBeUndefined(); // inactive loan
  });

  it("adds this month's card charges", () => {
    const sep = points[2];
    expect(line(2, "Card")?.value).toBe(450); // 400 + 50; the pending 20 is left out
    expect(sep.investments_as_of).toBe("2026-09-01");
    expect(sep.cash).toBe(4_200);
    expect(sep.debt).toBe(5_150);
    expect(sep.net_worth).toBe(11_150);
  });

  it("adds pending transactions when asked", () => {
    const sep = buildNetWorthSeries({ ...input, includePending: true }).points[2];
    expect(sep.cash).toBe(4_100);
    expect(sep.debt).toBe(5_170);
    expect(sep.net_worth).toBe(11_030);
  });

  it("shows a card in credit as negative debt", () => {
    const { points: pts } = buildNetWorthSeries({ ...input, transactions: [tx(4, "2026-07-02", 150)] });
    expect(pts[0].lines.find((l) => l.name === "Card")?.value).toBe(-50);
  });

  it("flags a mortgage, since the home's value isn't an asset here", () => {
    expect(result.has_mortgage).toBe(false);
    const withMortgage = buildNetWorthSeries({
      ...input,
      loans: [...input.loans, { loan_id: 3, loan_name: "House", balance: 300_000, is_active: true, is_mortgage: true }],
    });
    expect(withMortgage.has_mortgage).toBe(true);
    expect(withMortgage.points[0].debt).toBe(305_350);
  });

  it("returns nothing when there are no balances", () => {
    expect(buildNetWorthSeries({ ...input, seeds: [] }).points).toEqual([]);
  });

  it("handles month-end snapshots too (demo data)", () => {
    const { points: pts } = buildNetWorthSeries({
      ...input,
      seeds: [
        { account_id: 5, balance: 100, recorded_date: "2025-12-31" },
        { account_id: 5, balance: 200, recorded_date: "2026-01-31" },
      ],
      transactions: [],
      loans: [],
      holdings: [{ account_id: 5, snapshot_date: "2026-01-31", value: 50, is_cash: true }],
      today: "2026-01-31",
    });
    expect(pts.map((p) => [p.as_of, p.cash, p.investments])).toEqual([
      ["2025-12-31", 0, 100],
      ["2026-01-31", 50, 150],
    ]);
  });
});
