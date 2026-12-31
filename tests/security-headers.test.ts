import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "@/lib/security-headers";

const policy = (development: boolean) =>
  contentSecurityPolicy({ supabaseUrl: "https://abc.supabase.co/", development });

describe("contentSecurityPolicy", () => {
  it("only sends data to the app, Supabase and Plaid", () => {
    expect(policy(false)).toContain("connect-src 'self' https://abc.supabase.co https://production.plaid.com;");
    expect(policy(false)).toContain("img-src 'self' data: blob:;");
  });

  it("stops other sites from embedding the app", () => {
    expect(policy(false)).toContain("frame-ancestors 'none'");
  });

  it("allows eval and live reload in development only", () => {
    expect(policy(true)).toMatch(/'unsafe-eval'.* ws:/);
    expect(policy(false)).not.toMatch(/unsafe-eval|ws:/);
  });
});
