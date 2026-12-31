/** Plain-language message for a failed Face ID action. Face ID on a website is a passkey. */
export function passkeyErrorMessage(error: unknown): string {
  const { name, code, message, cause } = (error ?? {}) as {
    name?: string;
    code?: string;
    message?: string;
    cause?: { name?: string };
  };

  // The browser reports a cancelled prompt, a timeout and "no passkey here" the same way
  if (name === "NotAllowedError" || cause?.name === "NotAllowedError" || code === "ERROR_CEREMONY_ABORTED") {
    return "Face ID was cancelled, or it isn't set up for this app yet.";
  }
  switch (code) {
    case "passkey_disabled":
      return "Face ID is turned off in Supabase. Turn it on under Authentication, then Passkeys.";
    case "insufficient_aal":
      return "To change Face ID, sign out and sign in with your password and 6-digit code.";
    case "webauthn_credential_not_found":
      return "Face ID was removed from your account. Sign in with your password, then set it up again.";
    case "webauthn_credential_exists":
    case "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED":
      return "Face ID is already set up.";
    case "ERROR_INVALID_DOMAIN":
    case "ERROR_INVALID_RP_ID":
      return "Face ID only works on the live site, at the address set in Supabase.";
  }
  return message || "Face ID didn't work. Try again, or use your password.";
}
