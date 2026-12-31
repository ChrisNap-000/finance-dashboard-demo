import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountBalances } from "@/types/account";

export async function fetchAccountBalances(
  supabase: SupabaseClient
): Promise<AccountBalances> {
  const [balancesRes, transactionsRes, accountsRes] = await Promise.all([
    supabase
      .from("dim_starting_balances")
      .select("account_id, balance, recorded_date"),
    supabase
      .from("fct_transactions")
      .select("account_id, amount, transaction_date"),
    supabase
      .from("dim_accounts")
      .select("id:account_id, account_name"),
  ]);

  if (balancesRes.error) throw balancesRes.error;
  if (transactionsRes.error) throw transactionsRes.error;
  if (accountsRes.error) throw accountsRes.error;

  const accountMap = new Map<number, string>(
    (accountsRes.data ?? []).map((a: { id: number; account_name: string }) => [
      a.id,
      a.account_name,
    ])
  );

  const seedBalances = balancesRes.data ?? [];
  const transactions = transactionsRes.data ?? [];

  const latestSeeds = new Map<
    number,
    { balance: number; recorded_date: string }
  >();
  for (const seed of seedBalances) {
    const existing = latestSeeds.get(seed.account_id);
    if (!existing || seed.recorded_date > existing.recorded_date) {
      latestSeeds.set(seed.account_id, {
        balance: Number(seed.balance),
        recorded_date: seed.recorded_date,
      });
    }
  }

  const result: AccountBalances = {};

  for (const [accountId, seed] of latestSeeds) {
    const accountName = accountMap.get(accountId);
    if (!accountName) continue;

    const postSeedSum = transactions
      .filter(
        (t: { account_id: number; transaction_date: string; amount: number }) =>
          t.account_id === accountId &&
          t.transaction_date > seed.recorded_date
      )
      .reduce(
        (sum: number, t: { amount: number }) => sum + Number(t.amount),
        0
      );

    result[accountName] = seed.balance + postSeedSum;
  }

  return result;
}
