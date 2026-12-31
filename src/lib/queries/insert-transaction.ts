import type { SupabaseClient } from "@supabase/supabase-js";

export interface TransactionInsert {
  transaction_date: string;
  account_id: number;
  transaction_type: string;
  vendor_name: string | null;
  amount: number;
  category: string | null;
  check_number: string | null;
  notes: string | null;
  user_id: string;
}

export async function insertTransaction(
  supabase: SupabaseClient,
  data: TransactionInsert
): Promise<void> {
  const { error } = await supabase.from("fct_transactions").insert(data);
  if (error) throw error;
}
