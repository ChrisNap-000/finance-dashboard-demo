import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/queries/fetch-all";

/** Transactions whose recurring charge the user marked "not a subscription". */
export async function fetchSubscriptionExclusions(supabase: SupabaseClient): Promise<number[]> {
  const rows = await fetchAll<{ transaction_id: number }>((from, to) =>
    supabase.from("subscription_exclusions").select("transaction_id").eq("is_excluded", true).order("transaction_id").range(from, to)
  );
  return rows.map((r) => Number(r.transaction_id));
}

// user_id defaults to auth.uid() in the database. A charge that was restored
// before already has rows, so marking it again updates them.
export async function addSubscriptionExclusions(
  supabase: SupabaseClient,
  transactionIds: number[]
): Promise<void> {
  const { error } = await supabase
    .from("subscription_exclusions")
    .upsert(
      transactionIds.map((transaction_id) => ({ transaction_id, is_excluded: true })),
      { onConflict: "transaction_id" }
    );
  if (error) throw error;
}

// An update, not a delete, so the row keeps when the flag was set and removed.
export async function removeSubscriptionExclusions(
  supabase: SupabaseClient,
  transactionIds: number[]
): Promise<void> {
  const { error } = await supabase
    .from("subscription_exclusions")
    .update({ is_excluded: false })
    .in("transaction_id", transactionIds);
  if (error) throw error;
}
