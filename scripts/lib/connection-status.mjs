// Records sync health on plaid_connections (sql/01_core_tables.sql)
// so the Connections page can show "Last synced" and a Reconnect button.
//
// Both writes are best-effort: if the columns don't exist yet or the update
// fails, they log a warning and the sync carries on. A status write must
// never be the reason a sync fails.

/** Plaid's error from a failed API call, or null for any other error. */
export function plaidErrorFrom(err) {
  const data = err?.response?.data;
  if (!data?.error_code) return null;
  return { code: data.error_code, message: data.error_message ?? null };
}

async function update(supabase, connectionId, values, what) {
  if (connectionId == null) return;
  const { error } = await supabase
    .from("plaid_connections")
    .update(values)
    .eq("connection_id", connectionId);
  if (error) {
    console.warn(
      `  Could not record ${what} for connection ${connectionId} (are the sync status columns in sql/01_core_tables.sql missing?): ${error.message}`
    );
  }
}

/** Plaid returned data for this connection: stamp the time and clear any error. */
export function recordSyncSuccess(supabase, connectionId) {
  return update(
    supabase,
    connectionId,
    {
      last_synced_at: new Date().toISOString(),
      last_error_code: null,
      last_error_message: null,
      last_error_at: null,
    },
    "sync success"
  );
}

/**
 * Save a Plaid error (e.g. ITEM_LOGIN_REQUIRED) on the connection. Errors
 * that didn't come from Plaid, such as a database write failing, say nothing
 * about the connection, so they're not recorded here.
 */
export function recordSyncError(supabase, connectionId, err) {
  const plaidError = plaidErrorFrom(err);
  if (!plaidError) return Promise.resolve();
  return update(
    supabase,
    connectionId,
    {
      last_error_code: plaidError.code,
      last_error_message: plaidError.message,
      last_error_at: new Date().toISOString(),
    },
    "sync error"
  );
}
