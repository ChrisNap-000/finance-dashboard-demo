export interface AskClaudeAccess {
  /** Signed-in user, or null when nobody is signed in. */
  userId: string | null;
  /** SUPABASE_USER_ID: the one account allowed to use Ask Claude. */
  ownerId: string | undefined;
  /** From isVerifiedSession: signed in with the MFA code or a passkey. */
  verified: boolean;
}

/** Why a request to Ask Claude is refused, or null when it is allowed. */
export function askClaudeDenial({
  userId,
  ownerId,
  verified,
}: AskClaudeAccess): { status: number; error: string } | null {
  if (!userId) return { status: 401, error: "Unauthorized" };
  // A missing owner refuses everyone, so a forgotten setting can't open it up.
  if (!ownerId?.trim()) {
    return {
      status: 403,
      error: "Ask Claude is off because SUPABASE_USER_ID is not set on the server.",
    };
  }
  if (userId !== ownerId.trim()) {
    return { status: 403, error: "Ask Claude is not available for this account." };
  }
  if (!verified) {
    return { status: 403, error: "Sign in with your MFA code or Face ID to use Ask Claude." };
  }
  return null;
}
