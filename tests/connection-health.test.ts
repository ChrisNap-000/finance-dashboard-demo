import { describe, expect, it, vi } from "vitest";
import {
  connectionHealth,
  connectionsNeedingAttention,
  timeAgo,
  type PlaidConnection,
} from "@/lib/connection-health";
import { plaidErrorFrom, recordSyncError, recordSyncSuccess } from "../scripts/lib/connection-status.mjs";

const NOW = new Date("2026-12-07T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const conn = (c: Partial<PlaidConnection>): PlaidConnection => ({
  id: 1,
  institution_name: "Bank",
  connection_type: "bank",
  status: "active",
  inserted_at: "2026-07-01T00:00:00Z",
  last_synced_at: hoursAgo(2),
  last_error_code: null,
  last_error_message: null,
  last_error_at: null,
  ...c,
});

describe("connectionHealth", () => {
  it("asks for a reconnect when the bank needs a new login", () => {
    expect(connectionHealth(conn({ last_error_code: "ITEM_LOGIN_REQUIRED" }), NOW)).toBe("reauth");
    expect(connectionHealth(conn({ last_error_code: "PENDING_EXPIRATION" }), NOW)).toBe("reauth");
  });

  it("reports other Plaid errors as sync errors", () => {
    expect(connectionHealth(conn({ last_error_code: "INSTITUTION_DOWN" }), NOW)).toBe("error");
  });

  it("is unknown before the first recorded sync", () => {
    expect(connectionHealth(conn({ last_synced_at: null }), NOW)).toBe("unknown");
  });

  it("goes stale after 2 days for banks and 8 days for investments", () => {
    expect(connectionHealth(conn({ last_synced_at: hoursAgo(47) }), NOW)).toBe("ok");
    expect(connectionHealth(conn({ last_synced_at: hoursAgo(49) }), NOW)).toBe("stale");
    const inv = { connection_type: "investment" as const };
    expect(connectionHealth(conn({ ...inv, last_synced_at: hoursAgo(7 * 24) }), NOW)).toBe("ok");
    expect(connectionHealth(conn({ ...inv, last_synced_at: hoursAgo(9 * 24) }), NOW)).toBe("stale");
  });
});

describe("connectionsNeedingAttention", () => {
  it("lists active connections that need a reconnect, are failing, or are stale", () => {
    const list = [
      conn({ id: 1 }),
      conn({ id: 2, last_error_code: "ITEM_LOGIN_REQUIRED" }),
      conn({ id: 3, last_synced_at: hoursAgo(100) }),
      conn({ id: 4, last_error_code: "ITEM_LOGIN_REQUIRED", status: "disconnected" }),
      conn({ id: 5, last_synced_at: null }),
      conn({ id: 6, last_error_code: "INSTITUTION_DOWN" }),
    ];
    expect(connectionsNeedingAttention(list, NOW).map((c) => c.id)).toEqual([2, 3, 6]);
  });
});

describe("timeAgo", () => {
  it("reads naturally", () => {
    expect(timeAgo(NOW.toISOString(), NOW)).toBe("just now");
    expect(timeAgo(hoursAgo(1 / 60), NOW)).toBe("1 minute ago");
    expect(timeAgo(hoursAgo(3), NOW)).toBe("3 hours ago");
    expect(timeAgo(hoursAgo(49), NOW)).toBe("2 days ago");
  });
});

describe("sync scripts' status writes", () => {
  function fakeSupabase() {
    const updates: Record<string, unknown>[] = [];
    const client = {
      from: () => ({
        update: (values: Record<string, unknown>) => {
          updates.push(values);
          return { eq: async () => ({ error: null }) };
        },
      }),
    };
    return { client, updates };
  }
  const plaidError = { response: { data: { error_code: "ITEM_LOGIN_REQUIRED", error_message: "login required" } } };

  it("reads Plaid's error code off a failed API call", () => {
    expect(plaidErrorFrom(plaidError)).toEqual({ code: "ITEM_LOGIN_REQUIRED", message: "login required" });
    expect(plaidErrorFrom(new Error("db down"))).toBeNull();
  });

  it("saves Plaid errors and ignores database errors", async () => {
    const { client, updates } = fakeSupabase();
    await recordSyncError(client, 3, new Error("insert failed"));
    expect(updates).toEqual([]);
    await recordSyncError(client, 3, plaidError);
    expect(updates[0]).toMatchObject({ last_error_code: "ITEM_LOGIN_REQUIRED", last_error_message: "login required" });
  });

  it("clears the error on success", async () => {
    const { client, updates } = fakeSupabase();
    await recordSyncSuccess(client, 3);
    expect(updates[0]).toMatchObject({ last_error_code: null, last_error_message: null, last_error_at: null });
    expect(typeof updates[0].last_synced_at).toBe("string");
  });

  it("never throws when the status columns are missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const client = {
      from: () => ({ update: () => ({ eq: async () => ({ error: { message: "column does not exist" } }) }) }),
    };
    await expect(recordSyncSuccess(client, 3)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
