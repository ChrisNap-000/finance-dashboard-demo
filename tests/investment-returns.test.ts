import { describe, expect, it } from "vitest";
import {
  buildMonthlyReturns,
  chainLink,
  combineByMonth,
  coveredMonth,
  expandSchedules,
  growthSeries,
  rowsForPeriod,
  summarize,
  type BalanceSnapshot,
  type ContributionSchedule,
  type FlowClass,
  type InvestmentActivityRow,
  type InvestmentReturnRow,
} from "@/lib/investment-returns";

let nextId = 0;
function activity(
  account_id: number,
  activity_date: string,
  amount: number,
  flow_class: FlowClass
): InvestmentActivityRow {
  return {
    activity_id: `a${nextId++}`,
    account_id,
    account_name: `Account ${account_id}`,
    activity_date,
    amount,
    flow_class,
    is_external_flow: flow_class === "contribution" || flow_class === "withdrawal",
    source: "plaid",
    description: null,
    ticker: null,
  };
}

function snap(account_id: number, recorded_date: string, balance: number): BalanceSnapshot {
  return { account_id, account_name: `Account ${account_id}`, recorded_date, balance };
}

describe("coveredMonth", () => {
  it("assigns a period to the month of the day before it ends", () => {
    expect(coveredMonth("2026-08-01")).toBe("2026-07-01");
    expect(coveredMonth("2026-01-31")).toBe("2026-01-01");
    expect(coveredMonth("2026-01-01")).toBe("2025-12-01");
  });
});

describe("buildMonthlyReturns (Modified Dietz)", () => {
  // Jul 1 -> Aug 1 is 31 days. $1,000 deposited Jul 11 has 21 days left.
  const snapshots = [snap(1, "2026-07-01", 10_000), snap(1, "2026-08-01", 11_500)];
  const acts = [
    activity(1, "2026-07-11", 1_000, "contribution"),
    activity(1, "2026-07-20", 50, "dividend"),
    activity(1, "2026-07-25", -10, "fee"),
    // Lakeside's money-market sweep: never an external flow
    activity(1, "2026-07-12", -2_000, "sweep"),
    activity(1, "2026-07-12", 2_000, "sweep"),
    // On the closing snapshot date: belongs to the next period
    activity(1, "2026-08-01", 5_000, "contribution"),
  ];
  const [row] = buildMonthlyReturns(snapshots, acts, new Set([1]));

  it("separates deposits from growth", () => {
    expect(row.contributions).toBe(1_000);
    expect(row.withdrawals).toBeCloseTo(0, 10); // -0 when there are none
    expect(row.net_flow).toBe(1_000);
    expect(row.investment_gain).toBe(500); // 11,500 - 10,000 - 1,000
  });

  it("weights each flow by the share of the period left after it lands", () => {
    expect(row.weighted_flow).toBe(677.42); // 1,000 * 21 / 31
    const expected = (500 / (10_000 + (1_000 * 21) / 31)) * 100;
    expect(row.return_pct).toBeCloseTo(expected, 4);
    expect(row.return_pct).toBe(4.6828);
  });

  it("reports dividends and fees without counting them as flows", () => {
    expect(row.dividends).toBe(50);
    expect(row.fees).toBe(10);
  });

  it("labels the period by the month it covers", () => {
    expect(row.period_month).toBe("2026-07-01");
    expect(row.month_label).toBe("Jul 2026");
  });

  it("leaves gain and return empty for an account whose deposits aren't tracked", () => {
    const [untracked] = buildMonthlyReturns(snapshots, acts, new Set());
    expect(untracked.flows_tracked).toBe(false);
    expect(untracked.investment_gain).toBeNull();
    expect(untracked.return_pct).toBeNull();
  });

  it("counts a withdrawal as negative net flow", () => {
    const [r] = buildMonthlyReturns(
      [snap(1, "2026-07-01", 10_000), snap(1, "2026-08-01", 9_100)],
      [activity(1, "2026-07-01", -1_000, "withdrawal")],
      new Set([1])
    );
    expect(r.withdrawals).toBe(1_000);
    expect(r.net_flow).toBe(-1_000);
    expect(r.investment_gain).toBe(100);
    // Withdrawn on day 0: the whole period's weight comes off the base
    expect(r.return_pct).toBeCloseTo((100 / 9_000) * 100, 4);
  });
});

describe("chainLink", () => {
  it("compounds monthly returns instead of adding them", () => {
    expect(chainLink([10, -10])).toBeCloseTo(-1, 10);
    expect(chainLink([10, 10])).toBeCloseTo(21, 10);
  });

  it("skips months without a return, and is null when there are none", () => {
    expect(chainLink([null, 5, null])).toBeCloseTo(5, 10);
    expect(chainLink([null, null])).toBeNull();
    expect(chainLink([])).toBeNull();
  });
});

describe("combineByMonth", () => {
  const rows = buildMonthlyReturns(
    [
      snap(1, "2026-07-01", 1_000),
      snap(1, "2026-08-01", 1_100), // +10%
      snap(2, "2026-07-01", 3_000),
      snap(2, "2026-08-01", 3_000), // 0%
      snap(3, "2026-07-01", 500),
      snap(3, "2026-08-01", 900), // untracked deposits
    ],
    [],
    new Set([1, 2])
  );
  const [month] = combineByMonth(rows);

  it("sums balances of every account", () => {
    expect(month.start_balance).toBe(4_500);
    expect(month.end_balance).toBe(5_000);
  });

  it("weights accounts by size instead of averaging percentages", () => {
    expect(month.investment_gain).toBe(100);
    expect(month.return_pct).toBeCloseTo(2.5, 10); // 100 / 4,000, not (10% + 0%) / 2
  });
});

describe("summarize and growthSeries", () => {
  it("chain-links months into a time-weighted return", () => {
    const rows = buildMonthlyReturns(
      [snap(1, "2026-07-01", 1_000), snap(1, "2026-08-01", 1_100), snap(1, "2026-09-01", 1_210)],
      [],
      new Set([1])
    );
    const s = summarize(rows);
    expect(s.start_balance).toBe(1_000);
    expect(s.end_balance).toBe(1_210);
    expect(s.investment_gain).toBe(210);
    expect(s.twr_pct).toBeCloseTo(21, 6);
    expect(s.from).toBe("2026-07-01");
    expect(s.to).toBe("2026-09-01");
    expect(s.untracked_accounts).toEqual([]);
  });

  it("names untracked accounts in the summary", () => {
    const rows = buildMonthlyReturns([snap(9, "2026-07-01", 1), snap(9, "2026-08-01", 2)], [], new Set());
    expect(summarize(rows).untracked_accounts).toEqual(["Account 9"]);
  });

  it("tracks money put in next to what it's worth", () => {
    const rows = buildMonthlyReturns(
      [snap(1, "2026-07-01", 1_000), snap(1, "2026-08-01", 1_600)],
      [activity(1, "2026-07-16", 500, "contribution")],
      new Set([1])
    );
    const points = growthSeries(rows);
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({ date: "2026-07-01", balance: 1_000, invested: 1_000, growth: 0 });
    expect(points[1]).toMatchObject({ date: "2026-08-01", balance: 1_600, invested: 1_500, growth: 100 });
  });
});

describe("rowsForPeriod", () => {
  const rows = buildMonthlyReturns(
    [snap(1, "2025-12-01", 1), snap(1, "2026-01-01", 1), snap(1, "2026-02-01", 1), snap(1, "2026-03-01", 1)],
    [],
    new Set([1])
  );
  const months = (rs: InvestmentReturnRow[]) => rs.map((r) => r.period_month);

  it("picks the latest month, the latest year, or everything", () => {
    expect(months(rowsForPeriod(rows, "last"))).toEqual(["2026-02-01"]);
    expect(months(rowsForPeriod(rows, "ytd"))).toEqual(["2026-01-01", "2026-02-01"]);
    expect(months(rowsForPeriod(rows, "all"))).toEqual(["2025-12-01", "2026-01-01", "2026-02-01"]);
  });
});

describe("expandSchedules", () => {
  const names = new Map([[7, "Retirement"]]);
  const schedule = (s: Partial<ContributionSchedule>): ContributionSchedule => ({
    schedule_id: 1,
    account_id: 7,
    amount: 100,
    frequency: "monthly",
    payroll_vendor: null,
    anchor_date: "2026-01-01",
    effective_date: "2026-01-01",
    notes: null,
    ...s,
  });
  const dates = (rows: InvestmentActivityRow[]) => rows.map((r) => r.activity_date);

  it("clamps a 31st anchor to short months without drifting", () => {
    const rows = expandSchedules([schedule({ anchor_date: "2026-01-31" })], names, "2026-04-15");
    expect(dates(rows)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(rows.every((r) => r.is_external_flow && r.flow_class === "contribution")).toBe(true);
  });

  it("runs biweekly every 14 days from the anchor", () => {
    const rows = expandSchedules(
      [schedule({ frequency: "biweekly", anchor_date: "2026-01-02" })],
      names,
      "2026-01-31"
    );
    expect(dates(rows)).toEqual(["2026-01-02", "2026-01-16", "2026-01-30"]);
  });

  it("adds a payroll contribution per paycheck date, up to today", () => {
    const rows = expandSchedules(
      [schedule({ frequency: "payroll", payroll_vendor: "Acme Payroll" })],
      names,
      "2026-04-30",
      new Map([["Acme Payroll", ["2026-01-15", "2026-01-31", "2026-05-01"]]])
    );
    expect(dates(rows)).toEqual(["2026-01-15", "2026-01-31"]);
  });

  it("stops a schedule when the next version starts, and skips a $0 version", () => {
    const rows = expandSchedules(
      [
        schedule({ schedule_id: 1, anchor_date: "2026-01-10", effective_date: "2026-01-01" }),
        schedule({ schedule_id: 2, anchor_date: "2026-01-10", effective_date: "2026-03-01", amount: 0 }),
      ],
      names,
      "2026-05-31"
    );
    expect(dates(rows)).toEqual(["2026-01-10", "2026-02-10"]);
  });
});
