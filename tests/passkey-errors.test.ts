import { describe, expect, it } from "vitest";
import { passkeyErrorMessage } from "@/lib/passkey-errors";

describe("passkeyErrorMessage", () => {
  it("explains a cancelled prompt, wrapped or not", () => {
    expect(passkeyErrorMessage({ name: "NotAllowedError" })).toMatch(/cancelled/);
    expect(
      passkeyErrorMessage({ code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY", cause: { name: "NotAllowedError" } })
    ).toMatch(/cancelled/);
  });

  it("says what to do when Supabase refuses", () => {
    expect(passkeyErrorMessage({ code: "passkey_disabled" })).toMatch(/turned off in Supabase/);
    expect(passkeyErrorMessage({ code: "insufficient_aal" })).toMatch(/password and 6-digit code/);
  });

  it("falls back to the original message, then a general one", () => {
    expect(passkeyErrorMessage({ message: "Network down" })).toBe("Network down");
    expect(passkeyErrorMessage(null)).toMatch(/Try again/);
  });
});
