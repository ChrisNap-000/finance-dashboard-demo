import type { SupabaseClient } from "@supabase/supabase-js";
import type { RecurringInput } from "@/lib/recurring-charges";
import { fetchAll } from "@/lib/queries/fetch-all";
import { toTransactionRow } from "@/lib/queries/dashboard";

/**
 * Every transaction, for recurring charge detection. Uses get_filtered_transactions with no filters, so
 * overrides and is_pnl_included apply as everywhere else. Pending rows always come back: the caller applies
 * the pending toggle, but needs them to find every "not a subscription" flag.
 * Paged because the whole history can pass the 1,000-row cap.
 */
export async function fetchRecurringInputs(supabase: SupabaseClient): Promise<RecurringInput[]> {
  const rows = await fetchAll<Record<string, unknown>>((from, to) =>
    supabase
      .rpc("get_filtered_transactions", { p_include_pending: true })
      .order("transaction_id")
      .range(from, to)
  );
  return rows.map(toTransactionRow);
}
