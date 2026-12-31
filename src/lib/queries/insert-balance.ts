import type { SupabaseClient } from "@supabase/supabase-js";

export interface BalanceInsert {
  account_id: number;
  balance: number;
  recorded_date: string;
  notes: string | null;
  user_id: string;
}

export async function insertStartingBalance(
  supabase: SupabaseClient,
  data: BalanceInsert
): Promise<void> {
  const { error } = await supabase.from("dim_starting_balances").insert(data);
  if (error) throw error;
}
