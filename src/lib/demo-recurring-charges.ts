import type { RecurringInput } from "@/lib/recurring-charges";
import { loadDemoFilteredTransactions } from "@/lib/demo-queries";

/** Demo counterpart of fetchRecurringInputs, plus the date to judge "active" by. */
export async function loadDemoRecurringInputs(): Promise<{ rows: RecurringInput[]; asOf: string }> {
  const rows = await loadDemoFilteredTransactions({ years: [], months: [], days: [], transactionTypes: [] });
  // Demo data stops at a fixed month, so measure from its last transaction
  // rather than today, or every subscription would look cancelled.
  const asOf = rows.reduce((max, r) => (r.transaction_date > max ? r.transaction_date : max), "");
  return { rows, asOf };
}

/**
 * Demo counterpart of fetchSubscriptionExclusions. Demo transactions get their
 * ids when loaded, so the file names each one by date and vendor instead.
 */
export async function loadDemoSubscriptionExclusions(): Promise<number[]> {
  const [res, { rows }] = await Promise.all([
    fetch("/data/demo_subscription_exclusions.json"),
    loadDemoRecurringInputs(),
  ]);
  const flags: { transaction_date: string; vendor_name: string }[] = await res.json();
  return rows
    .filter((r) => flags.some((f) => f.transaction_date === r.transaction_date && f.vendor_name === r.vendor_name))
    .map((r) => r.transaction_id);
}
