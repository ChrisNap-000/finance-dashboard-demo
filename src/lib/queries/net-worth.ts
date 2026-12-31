import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildNetWorthSeries,
  type NetWorthAccount,
  type NetWorthHolding,
  type NetWorthLoan,
  type NetWorthResult,
  type NetWorthSeed,
  type NetWorthTransaction,
} from "@/lib/net-worth";
import { holdingCategory } from "@/lib/investment-holdings";
import { fetchInvestmentHoldings } from "@/lib/queries/investments";
import { fetchAll, localToday } from "@/lib/queries/fetch-all";

export async function fetchNetWorth(
  supabase: SupabaseClient,
  includePending: boolean
): Promise<NetWorthResult> {
  const [accountsRes, loansRes, seeds, transactions, holdings] = await Promise.all([
    supabase.from("dim_accounts").select("account_id, account_name, account_type"),
    supabase.from("dim_loans").select("loan_id, loan_name, balance, is_active, is_mortgage"),
    fetchAll<NetWorthSeed>((from, to) =>
      supabase
        .from("dim_starting_balances")
        .select("account_id, balance, recorded_date")
        .order("starting_balance_id")
        .range(from, to)
    ),
    fetchAll<NetWorthTransaction>((from, to) =>
      supabase
        .from("fct_transactions")
        .select("account_id, amount, transaction_date, is_pending, loan_id")
        .order("transaction_id")
        .range(from, to)
    ),
    // Holdings only split out brokerage cash; without them (tables missing,
    // or a failed request) cash just stays under investments.
    fetchInvestmentHoldings(supabase).catch(() => []),
  ]);

  if (accountsRes.error) throw accountsRes.error;
  if (loansRes.error) throw loansRes.error;

  return buildNetWorthSeries({
    accounts: (accountsRes.data ?? []) as NetWorthAccount[],
    loans: ((loansRes.data ?? []) as NetWorthLoan[]).map((l) => ({ ...l, balance: Number(l.balance) })),
    seeds: seeds.map((s) => ({ ...s, balance: Number(s.balance) })),
    transactions: transactions.map((t) => ({ ...t, amount: Number(t.amount) })),
    holdings: holdings.map(
      (h): NetWorthHolding => ({
        account_id: h.account_id,
        snapshot_date: h.snapshot_date,
        value: h.value,
        is_cash: holdingCategory(h.security_type, h.is_cash_equivalent) === "Cash",
      })
    ),
    today: localToday(),
    includePending,
  });
}
