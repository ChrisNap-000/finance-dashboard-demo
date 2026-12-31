import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  ROUTE_FRESHNESS,
  ROUTES_WITHOUT_FRESHNESS,
  demoFreshness,
  recordsAddedLabel,
  syncDayRange,
  summarizeFreshness,
  type DataFreshness,
} from "@/lib/data-freshness";
import { SYNC_TYPES, recordSyncRun, syncRunRow } from "../scripts/lib/sync-status.mjs";

const NOW = new Date("2026-12-14T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const data = (over: Partial<DataFreshness> = {}): DataFreshness => ({
  syncs: [
    { sync_type: "transactions", last_attempt_at: hoursAgo(5), last_success_at: hoursAgo(5), last_error: null },
    { sync_type: "investment_transactions", last_attempt_at: hoursAgo(50), last_success_at: hoursAgo(50), last_error: null },
    { sync_type: "investment_balances", last_attempt_at: hoursAgo(300), last_success_at: hoursAgo(300), last_error: null },
  ],
  sources: [
    { source: "transactions", last_added_at: hoursAgo(30) },
    { source: "account_balances", last_added_at: hoursAgo(2) },
    { source: "investment_transactions", last_added_at: hoursAgo(60) },
    { source: "investment_balances", last_added_at: hoursAgo(300) },
    { source: "holdings", last_added_at: hoursAgo(300) },
    { source: "loans", last_added_at: null },
  ],
  ...over,
});

describe("summarizeFreshness", () => {
  it("returns null for tabs without a note", () => {
    for (const route of ROUTES_WITHOUT_FRESHNESS) expect(summarizeFreshness(route, data())).toBeNull();
    expect(summarizeFreshness("/nowhere", data())).toBeNull();
  });

  it("uses only the tab's own syncs and sources", () => {
    const s = summarizeFreshness("/transactions", data())!;
    expect(s.lastSyncedAt).toBe(hoursAgo(5));
    expect(s.lastAddedAt).toBe(hoursAgo(30));
    // account_balances (2h ago) is newer but not on this tab
    expect(s.sourceDetails.map((d) => d.label)).toEqual(["Bank transactions"]);
  });

  it("takes the newest time across several syncs and sources", () => {
    const s = summarizeFreshness("/investments", data())!;
    expect(s.lastSyncedAt).toBe(hoursAgo(50));
    expect(s.lastAddedAt).toBe(hoursAgo(60));
    expect(s.syncDetails).toHaveLength(2);
  });

  it("skips sources with no rows instead of treating them as newest", () => {
    const s = summarizeFreshness("/loans", data())!;
    expect(s.lastAddedAt).toBe(hoursAgo(30));
    expect(s.sourceDetails.find((d) => d.label === "Loans")?.at).toBeNull();
  });

  it("flags a failed last run but keeps the last good sync time", () => {
    const d = data();
    d.syncs[0] = { ...d.syncs[0], last_attempt_at: hoursAgo(1), last_error: "ITEM_LOGIN_REQUIRED" };
    const s = summarizeFreshness("/dashboard", d)!;
    expect(s.syncFailed).toBe(true);
    expect(s.lastSyncedAt).toBe(hoursAgo(5));
    expect(s.syncDetails[0].error).toBe("ITEM_LOGIN_REQUIRED");
  });

  it("handles a sync that has never run", () => {
    const s = summarizeFreshness("/dashboard", data({ syncs: [] }))!;
    expect(s.lastSyncedAt).toBeNull();
    expect(s.syncFailed).toBe(false);
  });

  it("shows the record count of the newest sync, not another job's", () => {
    const d = data();
    d.syncs[0].records_added = 12;
    d.syncs[1].records_added = 0;
    d.syncs[2].records_added = 9;
    expect(summarizeFreshness("/net-worth", d)!.lastSyncRecordsAdded).toBe(12);
    const inv = summarizeFreshness("/investments", d)!;
    expect(inv.lastSyncRecordsAdded).toBe(0);
    expect(inv.syncDetails.map((s) => s.recordsAdded)).toEqual([0, 9]);
  });

  it("leaves the count out when it's unknown", () => {
    expect(summarizeFreshness("/dashboard", data())!.lastSyncRecordsAdded).toBeNull();
    expect(summarizeFreshness("/dashboard", data({ syncs: [] }))!.lastSyncRecordsAdded).toBeNull();
  });

  it("words the count for none, one and many", () => {
    expect([0, 1, 1234].map(recordsAddedLabel)).toEqual(["no new records", "1 record added", "1,234 records added"]);
  });

  it("covers the whole local day a sync ran", () => {
    const synced = new Date(2026, 11, 31, 2, 15);
    const { from, to } = syncDayRange(synced.toISOString());
    expect(new Date(from)).toEqual(new Date(2026, 11, 31));
    expect(new Date(to)).toEqual(new Date(2027, 0, 1));
  });

  it("covers every tab in demo mode", () => {
    for (const route of Object.keys(ROUTE_FRESHNESS)) {
      const s = summarizeFreshness(route, demoFreshness(NOW))!;
      expect(s.lastSyncedAt).not.toBeNull();
      expect(s.lastAddedAt).not.toBeNull();
    }
  });
});

describe("route coverage", () => {
  it("gives every sidebar tab a note or lists it as deliberately skipped", () => {
    const sidebar = readFileSync(new URL("../src/components/layout/app-sidebar.tsx", import.meta.url), "utf8");
    const hrefs = [...sidebar.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      const covered = href in ROUTE_FRESHNESS || ROUTES_WITHOUT_FRESHNESS.includes(href);
      expect(covered, `${href} needs an entry in ROUTE_FRESHNESS or ROUTES_WITHOUT_FRESHNESS`).toBe(true);
    }
  });

  it("only names sync types the database accepts", () => {
    for (const route of Object.values(ROUTE_FRESHNESS)) {
      for (const t of route.syncs) expect(SYNC_TYPES).toContain(t);
    }
  });
});

describe("syncRunRow", () => {
  it("stamps success and clears the error on a clean run", () => {
    expect(syncRunRow("u1", "transactions", null, NOW)).toEqual({
      user_id: "u1",
      sync_type: "transactions",
      last_attempt_at: NOW.toISOString(),
      last_success_at: NOW.toISOString(),
      last_error: null,
    });
  });

  it("leaves last_success_at out on a failed run so the upsert keeps the old one", () => {
    const row = syncRunRow("u1", "transactions", new Error("boom"), NOW);
    expect(row).not.toHaveProperty("last_success_at");
    expect(row.last_error).toBe("boom");
  });
});

describe("recordSyncRun", () => {
  const fakeSupabase = (result: { error: { message: string } | null } | Error) => {
    const upsert = vi.fn(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)));
    return { client: { from: vi.fn(() => ({ upsert })) }, upsert };
  };

  it("upserts on user and sync type", async () => {
    const { client, upsert } = fakeSupabase({ error: null });
    await recordSyncRun(client, "u1", "transactions");
    expect(client.from).toHaveBeenCalledWith("sync_status");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ sync_type: "transactions" }), {
      onConflict: "user_id,sync_type",
    });
  });

  it("never throws when the write fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(recordSyncRun(fakeSupabase({ error: { message: "no table" } }).client, "u1", "transactions")).resolves.toBeUndefined();
    await expect(recordSyncRun(fakeSupabase(new Error("network")).client, "u1", "transactions")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("does nothing without a user id", async () => {
    const { client } = fakeSupabase({ error: null });
    await recordSyncRun(client, undefined, "transactions");
    expect(client.from).not.toHaveBeenCalled();
  });
});
