import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { createClient } from "@supabase/supabase-js";
import { recordSyncError, recordSyncSuccess } from "./lib/connection-status.mjs";
import { recordSyncRun } from "./lib/sync-status.mjs";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const plaidConfig = new Configuration({
  basePath: PlaidEnvironments[process.env.PLAID_ENV] || PlaidEnvironments.production,
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
      "PLAID-SECRET": process.env.PLAID_SECRET,
    },
  },
});
const plaidClient = new PlaidApi(plaidConfig);

const USER_ID = process.env.SUPABASE_USER_ID;

// Pending holds (hotels, rental cars) can sit for more than a week, so look
// back far enough to still see them and the posted versions that replace them.
const LOOKBACK_DAYS = 14;

// Pending rows dated before the lookback window can't be "seen" (Plaid won't
// return them), so the stale check only applies inside the window. Past this
// age a still-pending row is treated as dropped and removed regardless.
const MAX_PENDING_AGE_DAYS = 30;

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
}

async function loadBankConnections() {
  const { data, error } = await supabase
    .from("plaid_connections")
    .select("connection_id, access_token")
    .eq("user_id", USER_ID)
    .eq("connection_type", "bank")
    .eq("status", "active");

  if (error) throw new Error(`Failed to load bank tokens: ${error.message}`);
  return data ?? [];
}

async function loadAccountMapping() {
  const { data, error } = await supabase
    .from("dim_accounts")
    .select("account_id, account_name")
    .eq("user_id", USER_ID);

  if (error) throw new Error(`Failed to load accounts: ${error.message}`);
  return data;
}

async function getPlaidAccounts(accessToken) {
  const response = await plaidClient.accountsGet({ access_token: accessToken });
  return response.data.accounts;
}

async function fetchTransactions(accessToken, startDate, endDate) {
  const allTransactions = [];
  let hasMore = true;
  let offset = 0;

  while (hasMore) {
    const response = await plaidClient.transactionsGet({
      access_token: accessToken,
      start_date: startDate,
      end_date: endDate,
      options: { count: 500, offset },
    });

    allTransactions.push(...response.data.transactions);
    offset += response.data.transactions.length;
    hasMore = offset < response.data.total_transactions;
  }

  return allTransactions;
}

function extractCategory(txn) {
  if (txn.personal_finance_category) {
    return {
      category: txn.personal_finance_category.primary,
      notes: txn.personal_finance_category.detailed,
    };
  }
  if (txn.category && txn.category.length > 0) {
    return {
      category: txn.category[0],
      notes: txn.category[txn.category.length - 1],
    };
  }
  return { category: null, notes: null };
}

// When a pending transaction posts, Plaid issues a new transaction_id and
// points back to the pending one via pending_transaction_id. Updating the
// existing row (instead of inserting a new one) keeps its transaction_id, so
// overrides and loan tags set while it was pending stay attached.
async function promotePending(pendingPlaidId, row) {
  const { data: existing, error: findError } = await supabase
    .from("fct_transactions")
    .select("transaction_id")
    .eq("user_id", USER_ID)
    .eq("plaid_transaction_id", pendingPlaidId)
    .maybeSingle();
  if (findError) throw new Error(findError.message);
  if (!existing) return null;

  const { error } = await supabase
    .from("fct_transactions")
    .update(row)
    .eq("transaction_id", existing.transaction_id);
  if (error) throw new Error(error.message);
  return existing.transaction_id;
}

// Plaid ids already stored, so the log can list only rows this run adds.
// Chunked to keep the PostgREST `in` filter within URL length limits.
async function loadExistingPlaidIds(plaidIds) {
  const existing = new Set();
  for (let i = 0; i < plaidIds.length; i += 100) {
    const { data, error } = await supabase
      .from("fct_transactions")
      .select("plaid_transaction_id")
      .eq("user_id", USER_ID)
      .in("plaid_transaction_id", plaidIds.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) existing.add(r.plaid_transaction_id);
  }
  return existing;
}

// GitHub keeps these logs, so no vendor names or amounts. Look a row up by its id.
function logRow(label, transactionId, row) {
  console.log(`    [${label}] transaction_id=${transactionId}  ${row.transaction_date}`);
}

// Pending rows on these accounts that Plaid no longer returns were either
// dropped (expired holds, canceled orders) or posted without a link back.
// Either way they're gone from the bank's side, so remove them. Overrides
// go first because their foreign key has no ON DELETE CASCADE.
async function removeStalePending(accountIds, seenPlaidIds, windowStart) {
  if (accountIds.length === 0) return 0;

  const { data: pendingRows, error } = await supabase
    .from("fct_transactions")
    .select("transaction_id, plaid_transaction_id, transaction_date")
    .eq("user_id", USER_ID)
    .eq("is_pending", true)
    .in("account_id", accountIds);
  if (error) throw new Error(error.message);

  const maxAgeCutoff = daysAgo(MAX_PENDING_AGE_DAYS);
  const staleIds = (pendingRows ?? [])
    .filter((r) =>
      r.transaction_date >= windowStart
        ? !seenPlaidIds.has(r.plaid_transaction_id)
        : r.transaction_date < maxAgeCutoff
    )
    .map((r) => r.transaction_id);
  if (staleIds.length === 0) return 0;

  const { error: ovrError } = await supabase
    .from("transaction_overrides")
    .delete()
    .in("transaction_id", staleIds);
  if (ovrError) throw new Error(ovrError.message);

  const { error: delError } = await supabase
    .from("fct_transactions")
    .delete()
    .in("transaction_id", staleIds);
  if (delError) throw new Error(delError.message);

  for (const id of staleIds) console.log(`    [removed] transaction_id=${id}`);
  return staleIds.length;
}

async function main() {
  console.log("Starting daily transaction sync...");

  const bankConnections = await loadBankConnections();
  console.log(`Found ${bankConnections.length} active bank connection(s)`);

  if (bankConnections.length === 0) {
    console.log("No active bank connections. Exiting.");
    return;
  }

  const dbAccounts = await loadAccountMapping();
  const nameToId = new Map(dbAccounts.map((a) => [a.account_name, a.account_id]));

  const endDate = new Date().toISOString().split("T")[0];
  const startDate = daysAgo(LOOKBACK_DAYS);

  console.log(`Fetching transactions from ${startDate} to ${endDate}`);

  let totalInserted = 0;
  let totalPending = 0;
  let totalPromoted = 0;
  let totalRemoved = 0;
  let totalSkipped = 0;
  const errors = [];

  for (const { connection_id: connectionId, access_token: token } of bankConnections) {
    try {
      const plaidAccounts = await getPlaidAccounts(token);
      const plaidIdToDbId = new Map();

      for (const pa of plaidAccounts) {
        for (const [dbName, dbId] of nameToId) {
          const paName = (pa.name || "").toLowerCase();
          const paOfficial = (pa.official_name || "").toLowerCase();
          const dbLower = dbName.toLowerCase();

          if (
            paName.includes(dbLower) ||
            paOfficial.includes(dbLower) ||
            dbLower.includes(paName)
          ) {
            plaidIdToDbId.set(pa.account_id, dbId);
            break;
          }
        }
      }

      if (process.env.PLAID_ACCOUNT_MAPPING) {
        const manual = JSON.parse(process.env.PLAID_ACCOUNT_MAPPING);
        for (const [plaidId, dbId] of Object.entries(manual)) {
          plaidIdToDbId.set(plaidId, dbId);
        }
      }

      const transactions = await fetchTransactions(token, startDate, endDate);
      const pendingCount = transactions.filter((t) => t.pending).length;
      console.log(
        `  Fetched ${transactions.length} transactions from token (${pendingCount} pending)`
      );

      // Every Plaid id returned this run, plus the pending ids that posted
      // transactions point back to, recorded before any write so a failed
      // write never gets its row treated as stale below.
      const seenPlaidIds = new Set();
      for (const t of transactions) {
        seenPlaidIds.add(t.transaction_id);
        if (t.pending_transaction_id) seenPlaidIds.add(t.pending_transaction_id);
      }

      // If Plaid ever returns a pending transaction alongside the posted one
      // that replaces it, writing the pending one would recreate a duplicate
      // right after the posted one promotes the stored row.
      const supersededPendingIds = new Set(
        transactions
          .filter((t) => !t.pending && t.pending_transaction_id)
          .map((t) => t.pending_transaction_id)
      );

      const existingPlaidIds = await loadExistingPlaidIds(
        transactions.map((t) => t.transaction_id)
      );

      // Unmapped accounts are skipped every run by design, so only real write
      // errors should hold back cleanup.
      let writeFailures = 0;

      for (const txn of transactions) {
        if (txn.pending && supersededPendingIds.has(txn.transaction_id)) continue;

        const dbAccountId = plaidIdToDbId.get(txn.account_id);
        if (!dbAccountId) {
          totalSkipped++;
          continue;
        }

        const { category, notes } = extractCategory(txn);

        const row = {
          transaction_date: txn.authorized_date || txn.date,
          account_id: dbAccountId,
          transaction_type: txn.amount < 0 ? "Income" : "Expense",
          vendor_name: txn.merchant_name || txn.name || null,
          amount: -txn.amount,
          category,
          check_number: txn.check_number || null,
          notes,
          plaid_transaction_id: txn.transaction_id,
          is_pending: txn.pending,
          user_id: USER_ID,
        };

        try {
          if (!txn.pending && txn.pending_transaction_id) {
            const promotedId = await promotePending(txn.pending_transaction_id, row);
            if (promotedId !== null) {
              logRow("promoted", promotedId, row);
              totalPromoted++;
              continue;
            }
          }

          const { data: written, error } = await supabase
            .from("fct_transactions")
            .upsert(row, { onConflict: "plaid_transaction_id" })
            .select("transaction_id")
            .single();
          if (error) throw new Error(error.message);

          if (!existingPlaidIds.has(txn.transaction_id)) {
            logRow(txn.pending ? "new pending" : "new posted", written.transaction_id, row);
          }
          if (txn.pending) totalPending++;
          else totalInserted++;
        } catch (err) {
          console.error(`  Error writing ${txn.transaction_id}: ${err.message}`);
          totalSkipped++;
          writeFailures++;
        }
      }

      // Only reached when the fetch succeeded, so an API error never wipes
      // this token's pending rows. Any failed write also skips cleanup for
      // this run, so nothing is deleted on a partial sync; the next clean run
      // catches up.
      if (writeFailures > 0) {
        console.log("  Skipping stale-pending cleanup: some writes failed this run");
      } else {
        const tokenAccountIds = [...new Set(plaidIdToDbId.values())];
        totalRemoved += await removeStalePending(tokenAccountIds, seenPlaidIds, startDate);
      }
      await recordSyncSuccess(supabase, connectionId);
    } catch (err) {
      await recordSyncError(supabase, connectionId, err);
      const plaidError = err.response?.data;
      const msg = plaidError
        ? `Token error: ${plaidError.error_code} — ${plaidError.error_message}`
        : `Token error: ${err.message}`;
      console.error(`  ${msg}`);
      errors.push(msg);
    }
  }

  console.log(
    `\nSync complete: ${totalInserted} posted inserted/updated, ` +
      `${totalPending} pending inserted/updated, ` +
      `${totalPromoted} pending promoted to posted, ` +
      `${totalRemoved} stale pending removed, ${totalSkipped} skipped`
  );
  return errors;
}

// Records the run on sync_status, then exits nonzero
// on any error so the workflow's failure step opens an issue.
async function finish(err) {
  await recordSyncRun(supabase, USER_ID, "transactions", err);
  if (err) process.exit(1);
}

main()
  .then((errors = []) => {
    if (errors.length === 0) return finish(null);
    console.error(`Errors: ${errors.join("; ")}`);
    return finish(new Error(errors.join("; ")));
  })
  .catch((err) => {
    console.error("Fatal error:", err.message);
    return finish(err);
  });
