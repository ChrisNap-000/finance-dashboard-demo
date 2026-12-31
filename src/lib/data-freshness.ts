// "Synced X ago" and "Newest record added X ago" for each dashboard tab.
// Sync times come from sync_status, written by the sync scripts; record
// times from get_data_freshness(). Both are in sql/06_sync_and_server.sql.

export type SyncType = "transactions" | "investment_transactions" | "investment_balances";

export type DataSource =
  | "transactions"
  | "investment_transactions"
  | "investment_balances"
  | "account_balances"
  | "holdings"
  | "loans";

export interface SyncStatusRow {
  sync_type: SyncType;
  last_attempt_at: string;
  last_success_at: string | null;
  last_error: string | null;
  /** Plaid rows inserted on the day of last_success_at. Missing or null if not counted. */
  records_added?: number | null;
}

export interface SourceFreshnessRow {
  source: DataSource;
  last_added_at: string | null;
}

export interface DataFreshness {
  syncs: SyncStatusRow[];
  sources: SourceFreshnessRow[];
}

export interface RouteFreshness {
  /** Sync jobs that feed the tab. Empty for tabs whose data is entered by hand. */
  syncs: SyncType[];
  /** Data the tab reads */
  sources: DataSource[];
}

export const SYNC_LABELS: Record<SyncType, string> = {
  transactions: "Bank transactions (daily)",
  investment_transactions: "Investment transactions (weekly)",
  investment_balances: "Investment balances and holdings (monthly)",
};

export const SOURCE_LABELS: Record<DataSource, string> = {
  transactions: "Bank transactions",
  investment_transactions: "Investment transactions",
  investment_balances: "Investment balances",
  account_balances: "Bank balances",
  holdings: "Holdings",
  loans: "Loans",
};

const BANK: RouteFreshness = { syncs: ["transactions"], sources: ["transactions"] };
const LOANS: RouteFreshness = { syncs: ["transactions"], sources: ["loans", "transactions"] };

/**
 * What each tab reads. Tabs not listed (Ask Claude, Add Balance, Connections)
 * show no note; Connections has its own per-bank sync status.
 */
export const ROUTE_FRESHNESS: Record<string, RouteFreshness> = {
  "/dashboard": { syncs: ["transactions"], sources: ["transactions", "account_balances"] },
  "/budget": BANK,
  "/monthly-analysis": BANK,
  "/transactions": BANK,
  "/subscriptions": BANK,
  "/investments": {
    syncs: ["investment_transactions", "investment_balances"],
    sources: ["investment_transactions", "investment_balances"],
  },
  "/investments/holdings": {
    syncs: ["investment_balances", "investment_transactions"],
    sources: ["holdings", "investment_transactions"],
  },
  "/loans": LOANS,
  "/mortgage": LOANS,
  "/net-worth": {
    syncs: ["transactions", "investment_balances"],
    sources: ["transactions", "account_balances", "investment_balances", "holdings", "loans"],
  },
};

/** Tabs that deliberately have no note */
export const ROUTES_WITHOUT_FRESHNESS = ["/ask-claude", "/add-balance", "/connections", "/settings"];

export interface FreshnessDetail {
  label: string;
  /** ISO time, null if never */
  at: string | null;
  /** Set when that sync's last run failed */
  error: string | null;
  /** Rows inserted on the day of that sync's last successful run; null if unknown or not a sync */
  recordsAdded: number | null;
}

export interface FreshnessSummary {
  /** Newest successful sync among the tab's jobs; null if none ran yet */
  lastSyncedAt: string | null;
  /** New rows from that same sync; null if it wasn't counted */
  lastSyncRecordsAdded: number | null;
  /** At least one of the tab's jobs failed its most recent run */
  syncFailed: boolean;
  /** Newest insert or real update across the tab's data; null if no rows */
  lastAddedAt: string | null;
  syncDetails: FreshnessDetail[];
  sourceDetails: FreshnessDetail[];
}

function newest(times: (string | null)[]): string | null {
  let best: string | null = null;
  for (const t of times) {
    if (t && (!best || new Date(t).getTime() > new Date(best).getTime())) best = t;
  }
  return best;
}

/**
 * The day a sync ran, in the browser's time zone, as an inserted_at range:
 * from its midnight up to the next one.
 */
export function syncDayRange(syncedAt: string): { from: string; to: string } {
  const d = new Date(syncedAt);
  return {
    from: new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(),
    to: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString(),
  };
}

/** "12 records added", "1 record added" or "no new records" */
export function recordsAddedLabel(count: number): string {
  if (count === 0) return "no new records";
  return `${count.toLocaleString("en-US")} ${count === 1 ? "record" : "records"} added`;
}

/** The note for one tab, or null if the tab has none. */
export function summarizeFreshness(pathname: string, data: DataFreshness): FreshnessSummary | null {
  const route = ROUTE_FRESHNESS[pathname];
  if (!route) return null;

  const syncByType = new Map(data.syncs.map((s) => [s.sync_type, s]));
  const sourceByName = new Map(data.sources.map((s) => [s.source, s]));

  const syncDetails = route.syncs.map((type): FreshnessDetail => {
    const s = syncByType.get(type);
    return { label: SYNC_LABELS[type], at: s?.last_success_at ?? null, error: s?.last_error ?? null, recordsAdded: s?.records_added ?? null };
  });
  const sourceDetails = route.sources.map(
    (source): FreshnessDetail => ({
      label: SOURCE_LABELS[source],
      at: sourceByName.get(source)?.last_added_at ?? null,
      error: null,
      recordsAdded: null,
    })
  );

  const lastSyncedAt = newest(syncDetails.map((d) => d.at));
  return {
    lastSyncedAt,
    lastSyncRecordsAdded: syncDetails.find((d) => d.at !== null && d.at === lastSyncedAt)?.recordsAdded ?? null,
    syncFailed: syncDetails.some((d) => d.error !== null),
    lastAddedAt: newest(sourceDetails.map((d) => d.at)),
    syncDetails,
    sourceDetails,
  };
}

/** Fixed times for demo mode, relative to now so the note always reads sensibly. */
export function demoFreshness(now: Date = new Date()): DataFreshness {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  return {
    syncs: [
      { sync_type: "transactions", last_attempt_at: ago(5), last_success_at: ago(5), last_error: null, records_added: 6 },
      { sync_type: "investment_transactions", last_attempt_at: ago(50), last_success_at: ago(50), last_error: null, records_added: 3 },
      { sync_type: "investment_balances", last_attempt_at: ago(24 * 12), last_success_at: ago(24 * 12), last_error: null, records_added: 9 },
    ],
    sources: [
      { source: "transactions", last_added_at: ago(5) },
      { source: "investment_transactions", last_added_at: ago(50) },
      { source: "investment_balances", last_added_at: ago(24 * 12) },
      { source: "account_balances", last_added_at: ago(24 * 20) },
      { source: "holdings", last_added_at: ago(24 * 12) },
      { source: "loans", last_added_at: ago(24 * 40) },
    ],
  };
}
