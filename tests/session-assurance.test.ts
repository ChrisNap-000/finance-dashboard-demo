import { describe, expect, it } from "vitest";
import { isVerifiedSession } from "@/lib/session-assurance";

const session = (currentLevel: string | null, ...methods: string[]) => ({
  currentLevel,
  currentAuthenticationMethods: methods.map((method) => ({ method, timestamp: 0 })),
});

describe("isVerifiedSession", () => {
  it("accepts a session that entered the code", () => {
    expect(isVerifiedSession(session("aal2", "totp", "password"))).toBe(true);
  });

  it("accepts a passkey session, which Supabase reports as aal1", () => {
    expect(isVerifiedSession(session("aal1", "passkey"))).toBe(true);
    expect(isVerifiedSession({ currentLevel: "aal1", currentAuthenticationMethods: ["passkey"] })).toBe(true);
  });

  it("refuses a password alone, a reset link, and no session", () => {
    expect(isVerifiedSession(session("aal1", "password"))).toBe(false);
    expect(isVerifiedSession(session("aal1", "recovery"))).toBe(false);
    expect(isVerifiedSession(session(null))).toBe(false);
    expect(isVerifiedSession(null)).toBe(false);
  });
});
