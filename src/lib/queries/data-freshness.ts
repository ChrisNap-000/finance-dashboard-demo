import type { SupabaseClient } from "@supabase/supabase-js";
import { syncDayRange, type DataFreshness, type SourceFreshnessRow, type SyncStatusRow } from "@/lib/data-freshness";

/**
 * Rows a sync added: inserted on the day it last succeeded, and from Plaid, so
 * hand-entered ones don't count. Pending ones do, whatever the toggle says:
 * this describes the sync, not spending. Null if it can't be counted, which
 * leaves the rest of the note working.
 */
async function countAddedOnSyncDay(supabase: SupabaseClient, sync: SyncStatusRow): Promise<number | null> {
  if (!sync.last_success_at) return null;
  const { from, to } = syncDayRange(sync.last_success_at);
  const inserted = (table: string) =>
    supabase
      .from(table)
      .select("*", { count: "exact", head: true })
      .gte("inserted_at", from)
      .lt("inserted_at", to);

  const queries = {
    transactions: () => [inserted("fct_transactions").not("plaid_transaction_id", "is", null)],
    investment_transactions: () => [inserted("fct_investment_transactions").eq("source", "plaid")],
    investment_balances: () => [
      // The note scripts/sync-investment-balances.mjs writes on its rows
      inserted("dim_starting_balances").eq("notes", "Plaid auto-sync"),
      inserted("fct_investment_holdings_snapshot"),
    ],
  }[sync.sync_type]();

  const results = await Promise.all(queries);
  if (results.some((r) => r.error || r.count === null)) return null;
  return results.reduce((sum, r) => sum + (r.count ?? 0), 0);
}

/** Sync times, newest-record times and last-sync record counts for every data source. */
export async function fetchDataFreshness(supabase: SupabaseClient): Promise<DataFreshness> {
  const [syncRes, sourceRes] = await Promise.all([
    supabase.from("sync_status").select("sync_type, last_attempt_at, last_success_at, last_error"),
    supabase.rpc("get_data_freshness"),
  ]);
  // Both are missing until sql/06_sync_and_server.sql runs; the note hides on error.
  if (syncRes.error) throw syncRes.error;
  if (sourceRes.error) throw sourceRes.error;
  const syncs = (syncRes.data ?? []) as SyncStatusRow[];
  const counts = await Promise.all(syncs.map((s) => countAddedOnSyncDay(supabase, s)));
  return {
    syncs: syncs.map((s, i) => ({ ...s, records_added: counts[i] })),
    sources: (sourceRes.data ?? []) as SourceFreshnessRow[],
  };
}
