// Records how each sync job's last run went on sync_status
// (sql/06_sync_and_server.sql), so every dashboard tab can show when its
// data was last synced.
//
// Best-effort, like connection-status.mjs: if the table doesn't exist yet or
// the write fails, it logs a warning and the sync carries on. A status write
// must never be the reason a sync fails.

/** sync_type values the table accepts */
export const SYNC_TYPES = ["transactions", "investment_transactions", "investment_balances"];

/**
 * Row to upsert for a finished run. A failed run leaves last_success_at out
 * of the row, so the upsert keeps the last good time.
 */
export function syncRunRow(userId, syncType, err, now = new Date()) {
  const at = now.toISOString();
  const row = {
    user_id: userId,
    sync_type: syncType,
    last_attempt_at: at,
    last_error: err ? String(err.message ?? err).slice(0, 1000) : null,
  };
  if (!err) row.last_success_at = at;
  return row;
}

/** Record a finished run: err is null for a clean run, or the run's error. */
export async function recordSyncRun(supabase, userId, syncType, err = null) {
  if (!userId) return;
  try {
    const { error } = await supabase
      .from("sync_status")
      .upsert(syncRunRow(userId, syncType, err), { onConflict: "user_id,sync_type" });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.warn(`  Could not record ${syncType} sync status (run sql/06_sync_and_server.sql?): ${e.message}`);
  }
}
