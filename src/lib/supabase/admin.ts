import { createClient } from "@supabase/supabase-js";

/**
 * Server only. Uses the service role key, which skips row-level security, so
 * check the user with getVerifiedUser first and filter every query by their id.
 * Plaid access tokens can only be read this way: signed-in users have no
 * permission on that column (sql/06_sync_and_server.sql).
 */
export function getSupabaseAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
