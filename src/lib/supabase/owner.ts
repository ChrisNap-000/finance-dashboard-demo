import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

/**
 * For API routes only the owner may use: the signed-in user after MFA, or the
 * response to refuse with. A missing SUPABASE_USER_ID refuses everyone, so a
 * forgotten setting can't open the route up.
 */
export async function requireOwner(): Promise<{ user: User } | { refusal: NextResponse }> {
  const user = await getVerifiedUser(await getSupabaseServerClient());
  if (!user) return { refusal: NextResponse.json({ error: "Sign in first." }, { status: 401 }) };
  if (user.id !== process.env.SUPABASE_USER_ID?.trim()) {
    return { refusal: NextResponse.json({ error: "Not available for this account." }, { status: 403 }) };
  }
  return { user };
}
