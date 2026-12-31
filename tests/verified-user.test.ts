import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

const client = (user: { id: string } | null, currentLevel: string, method: string) =>
  ({
    auth: {
      getUser: async () => ({ data: { user } }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel, currentAuthenticationMethods: [{ method, timestamp: 0 }] },
        }),
      },
    },
  }) as unknown as SupabaseClient;

const owner = { id: "owner" };

describe("getVerifiedUser", () => {
  it("returns the user after the MFA code or Face ID", async () => {
    expect(await getVerifiedUser(client(owner, "aal2", "totp"))).toBe(owner);
    expect(await getVerifiedUser(client(owner, "aal1", "passkey"))).toBe(owner);
  });

  it("returns nobody for a password alone", async () => {
    expect(await getVerifiedUser(client(owner, "aal1", "password"))).toBeNull();
  });

  it("returns nobody when Supabase doesn't recognize the session", async () => {
    expect(await getVerifiedUser(client(null, "aal2", "totp"))).toBeNull();
  });
});
