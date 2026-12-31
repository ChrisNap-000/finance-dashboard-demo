import { buildNetWorthSeries, type NetWorthResult } from "@/lib/net-worth";
import { holdingCategory } from "@/lib/investment-holdings";
import { loadDemoInvestmentHoldings } from "@/lib/demo-investment-queries";

interface DemoAccount {
  id: number;
  account_name: string;
  account_type: string;
}

interface DemoTransaction {
  transaction_date: string;
  account_id: number;
  amount: number;
  loan_id: number | null;
}

interface DemoBalance {
  account_id: number;
  balance: number;
  recorded_date: string;
}

interface DemoLoan {
  id: number;
  loan_name: string;
  balance: number;
  is_active: boolean;
  is_mortgage: boolean;
}

let cache: Promise<[DemoAccount[], DemoTransaction[], DemoBalance[], DemoLoan[]]> | null = null;

function loadDemoFiles() {
  cache ??= Promise.all([
    fetch("/data/demo_accounts.json").then((r) => r.json()),
    fetch("/data/demo_transactions.json").then((r) => r.json()),
    fetch("/data/demo_starting_balances.json").then((r) => r.json()),
    fetch("/data/demo_loans.json").then((r) => r.json()),
  ]);
  return cache;
}

/**
 * "Today" in demo mode: the last date in the demo data, so charts end where
 * the sample data does instead of running flat to the real date.
 */
async function demoToday(): Promise<string> {
  const [, transactions, balances] = await loadDemoFiles();
  return [...transactions.map((t) => t.transaction_date), ...balances.map((b) => b.recorded_date)].reduce(
    (m, d) => (d > m ? d : m),
    ""
  );
}

/** Net worth from the demo files. Demo transactions are all posted. */
export async function loadDemoNetWorth(): Promise<NetWorthResult> {
  const [[accounts, transactions, balances, loans], holdings, today] = await Promise.all([
    loadDemoFiles(),
    loadDemoInvestmentHoldings().catch(() => []),
    demoToday(),
  ]);

  return buildNetWorthSeries({
    accounts: accounts.map((a) => ({ account_id: a.id, account_name: a.account_name, account_type: a.account_type })),
    seeds: balances.map((b) => ({ account_id: b.account_id, balance: b.balance, recorded_date: b.recorded_date })),
    transactions: transactions.map((t) => ({
      account_id: t.account_id,
      amount: t.amount,
      transaction_date: t.transaction_date,
      is_pending: false,
      loan_id: t.loan_id ?? null,
    })),
    loans: loans.map((l) => ({
      loan_id: l.id,
      loan_name: l.loan_name,
      balance: l.balance,
      is_active: l.is_active,
      is_mortgage: l.is_mortgage,
    })),
    holdings: holdings.map((h) => ({
      account_id: h.account_id,
      snapshot_date: h.snapshot_date,
      value: h.value,
      is_cash: holdingCategory(h.security_type, h.is_cash_equivalent) === "Cash",
    })),
    today,
    includePending: false,
  });
}
