/**
 * Whether a session proved more than a password: either the 6-digit code was
 * entered ("aal2"), or it was started with a passkey. Supabase reports passkey
 * sessions as "aal1", so they have to be recognized by their sign-in method.
 *
 * The database applies the same rule in is_mfa_session()
 * (sql/06_sync_and_server.sql). Keep the two in step.
 */
export function isVerifiedSession(
  assurance:
    | {
        currentLevel: string | null;
        currentAuthenticationMethods: readonly (string | { method: string })[];
      }
    | null
    | undefined
): boolean {
  if (!assurance) return false;
  if (assurance.currentLevel === "aal2") return true;
  return assurance.currentAuthenticationMethods.some(
    (entry) => (typeof entry === "string" ? entry : entry.method) === "passkey"
  );
}
