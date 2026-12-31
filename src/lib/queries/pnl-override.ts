import type { SupabaseClient } from "@supabase/supabase-js";

export async function setTransactionPnlOverride(
  supabase: SupabaseClient,
  transactionId: number,
  pnlOverride: boolean | null
): Promise<void> {
  const { error } = await supabase.rpc("set_transaction_pnl_override", {
    p_transaction_id: transactionId,
    p_pnl_override: pnlOverride,
  });
  if (error) throw error;
}
