import type { SupabaseClient } from "@supabase/supabase-js";

export interface OverrideData {
  transaction_id: number;
  transaction_type?: string;
  vendor_name?: string;
  category?: string;
  notes?: string;
}

export async function upsertTransactionOverride(
  supabase: SupabaseClient,
  data: OverrideData
): Promise<void> {
  const { error } = await supabase.rpc("upsert_transaction_override", {
    p_transaction_id: data.transaction_id,
    p_transaction_type: data.transaction_type ?? null,
    p_vendor_name: data.vendor_name ?? null,
    p_category: data.category ?? null,
    p_notes: data.notes ?? null,
  });
  if (error) throw error;
}
