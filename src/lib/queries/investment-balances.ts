import type { SupabaseClient } from "@supabase/supabase-js";
import { INVESTMENT_ACCOUNT_IDS } from "@/config/constants";

export interface InvestmentBalanceRow {
  account_id: number;
  account_name: string;
  balance: number;
  recorded_date: string;
}

export async function fetchInvestmentBalances(
  supabase: SupabaseClient
): Promise<InvestmentBalanceRow[]> {
  const { data, error } = await supabase
    .from("dim_starting_balances")
    .select("account_id, balance, recorded_date, dim_accounts!inner(account_name)")
    .in("account_id", [...INVESTMENT_ACCOUNT_IDS])
    .order("recorded_date", { ascending: true });

  if (error) throw error;

  return (data ?? []).map((row: Record<string, unknown>) => {
    const account = row.dim_accounts as Record<string, unknown>;
    return {
      account_id: row.account_id as number,
      account_name: (account?.account_name as string) ?? "Unknown",
      balance: Number(row.balance),
      recorded_date: row.recorded_date as string,
    };
  });
}
