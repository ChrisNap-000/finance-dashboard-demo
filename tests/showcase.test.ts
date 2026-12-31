import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showcaseAction } from "@/lib/showcase";

describe("showcaseAction", () => {
  it("blocks every API route", () => {
    for (const path of ["/api", "/api/chat", "/api/plaid/connections/1"]) expect(showcaseAction(path)).toBe("block");
  });

  it("skips the sign-in pages and leaves the rest alone", () => {
    expect(showcaseAction("/login")).toBe("dashboard");
    expect(showcaseAction("/login/mfa")).toBe("dashboard");
    for (const path of ["/", "/dashboard", "/apiary"]) expect(showcaseAction(path)).toBe("continue");
  });
});

describe("the proxy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function visit(path: string) {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.resetModules();
    const { proxy } = await import("@/proxy");
    return proxy(new NextRequest(`https://showcase.example${path}`));
  }

  it("needs no keys and refuses API calls", async () => {
    expect((await visit("/api/chat")).status).toBe(404);
    expect((await visit("/dashboard")).status).toBe(200);
    expect((await visit("/login")).headers.get("location")).toBe("https://showcase.example/dashboard");
  });
});
