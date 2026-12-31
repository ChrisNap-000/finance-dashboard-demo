import { describe, expect, it } from "vitest";
import { describeSupabaseRequest } from "@/lib/supabase/dev-log";

const BASE = "https://example.supabase.co";

describe("describeSupabaseRequest", () => {
  it("shows a function call with its filters", () => {
    expect(
      describeSupabaseRequest(
        `${BASE}/rest/v1/rpc/get_dashboard_kpis`,
        "POST",
        '{"p_years":[2026],"p_months":[12]}'
      )
    ).toBe('rpc get_dashboard_kpis {"p_years":[2026],"p_months":[12]}');
  });

  it("shows a table read with its query", () => {
    expect(
      describeSupabaseRequest(`${BASE}/rest/v1/dim_accounts?select=account_id%2Caccount_name`)
    ).toBe("GET dim_accounts?select=account_id,account_name");
  });

  it("leaves out the values of a table write", () => {
    expect(
      describeSupabaseRequest(`${BASE}/rest/v1/dim_starting_balances`, "POST", '{"balance":100}')
    ).toBe("POST dim_starting_balances");
  });

  it("never describes sign-in requests", () => {
    expect(
      describeSupabaseRequest(
        `${BASE}/auth/v1/token?grant_type=password`,
        "POST",
        '{"password":"secret"}'
      )
    ).toBeNull();
  });
});
