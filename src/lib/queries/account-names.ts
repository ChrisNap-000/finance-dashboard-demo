import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountNameMap } from "@/types/account";

export async function fetchAccountNames(
  supabase: SupabaseClient
): Promise<AccountNameMap> {
  const { data, error } = await supabase
    .from("dim_accounts")
    .select("id:account_id, account_name")
    .order("account_name");

  if (error) throw error;

  const result: AccountNameMap = {};
  for (const row of data ?? []) {
    result[row.account_name] = row.id;
  }
  return result;
}
