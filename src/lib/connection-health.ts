// Health of a Plaid connection, from the sync status columns the GitHub
// Action scripts write (sql/01_core_tables.sql).

export interface PlaidConnection {
  id: number;
  institution_name: string;
  connection_type: "bank" | "investment";
  status: "active" | "disconnected";
  inserted_at: string;
  /** null until the first sync after the SQL is run, or when the columns don't exist yet */
  last_synced_at: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  last_error_at: string | null;
}

export type ConnectionHealth =
  /** The bank needs you to log in again: reconnect with Plaid Link update mode */
  | "reauth"
  /** The last sync failed for another reason (e.g. the bank's site is down) */
  | "error"
  /** No error, but no successful sync for longer than the schedule allows */
  | "stale"
  /** No sync recorded yet */
  | "unknown"
  | "ok";

// Plaid errors that Link update mode fixes: the user has to log in again,
// finish MFA, re-grant access, or unlock the account at the bank first.
export const REAUTH_ERROR_CODES: ReadonlySet<string> = new Set([
  "ITEM_LOGIN_REQUIRED",
  "PENDING_EXPIRATION",
  "PENDING_DISCONNECT",
  "INVALID_CREDENTIALS",
  "INVALID_MFA",
  "INVALID_UPDATED_USERNAME",
  "ITEM_LOCKED",
  "USER_SETUP_REQUIRED",
  "ACCESS_NOT_GRANTED",
  "NO_ACCOUNTS",
]);

const HOUR = 60 * 60 * 1000;

// Bank: daily sync, so two days without one means at least one run was
// missed. Investment: the transaction sync is weekly, so allow a week plus
// a day.
export const STALE_AFTER_MS: Record<PlaidConnection["connection_type"], number> = {
  bank: 48 * HOUR,
  investment: 8 * 24 * HOUR,
};

export function connectionHealth(conn: PlaidConnection, now: Date = new Date()): ConnectionHealth {
  if (conn.last_error_code) {
    return REAUTH_ERROR_CODES.has(conn.last_error_code) ? "reauth" : "error";
  }
  if (!conn.last_synced_at) return "unknown";
  const age = now.getTime() - new Date(conn.last_synced_at).getTime();
  return age > STALE_AFTER_MS[conn.connection_type] ? "stale" : "ok";
}

/** Active connections that need attention: reconnect, failing, or stale. */
export function connectionsNeedingAttention(
  connections: PlaidConnection[],
  now: Date = new Date()
): PlaidConnection[] {
  return connections.filter((c) => {
    if (c.status !== "active") return false;
    const h = connectionHealth(c, now);
    return h === "reauth" || h === "error" || h === "stale";
  });
}

/** "just now", "3 hours ago", "2 days ago" */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
