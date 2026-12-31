import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isVerifiedSession } from "@/lib/session-assurance";

/**
 * The signed-in user for an API route, or null if nobody is signed in or the
 * session only used a password. src/proxy.ts checks this too, but a route must
 * not depend on it: anything that gets past the proxy would then skip MFA.
 */
export async function getVerifiedUser(supabase: SupabaseClient): Promise<User | null> {
  // getUser has Supabase confirm the session is real before its level is read
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return isVerifiedSession(assurance) ? user : null;
}
