// Weekly sync of Plaid investment transactions (deposits, withdrawals,
// dividends, interest, fees, buys, sells) into fct_investment_transactions.
// The Investments page uses the deposits and withdrawals to separate market
// growth from money moved in or out.
//
// Usage:
//   node scripts/sync-investment-transactions.mjs              last 30 days (overlaps the
//                                                              previous weekly run, so a
//                                                              late-posting row isn't missed)
//   node scripts/sync-investment-transactions.mjs --backfill   from BACKFILL_START
//   node scripts/sync-investment-transactions.mjs --dry-run    print, don't write
// Locally: node --env-file=.env.local scripts/sync-investment-transactions.mjs ...
// (needs SUPABASE_USER_ID, which the GitHub workflow provides as a secret).
import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { createClient } from "@supabase/supabase-js";
import { loadInvestmentAccountIds, mapPlaidAccounts } from "./lib/investment-account-mapping.mjs";
import { classifyInvestmentTransaction, normalizeAmount } from "./lib/investment-flow-class.mjs";
import { recordSyncError, recordSyncSuccess } from "./lib/connection-status.mjs";
import { recordSyncRun } from "./lib/sync-status.mjs";

// One month before the first balance snapshot (2026-07-01), so every
// tracked period has its flows.
const BACKFILL_START = "2026-06-01";
const LOOKBACK_DAYS = 30;
const PAGE_SIZE = 500;

const args = new Set(process.argv.slice(2));
const backfill = args.has("--backfill");
const dryRun = args.has("--dry-run");

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const plaidClient = new PlaidApi(
  new Configuration({
    basePath: PlaidEnvironments.production,
    baseOptions: {
      headers: {
        "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
        "PLAID-SECRET": process.env.PLAID_SECRET,
      },
    },
  })
);

const USER_ID = process.env.SUPABASE_USER_ID;

function isoDate(d) {
  return d.toISOString().split("T")[0];
}

async function loadInvestmentConnections() {
  const { data, error } = await supabase
    .from("plaid_connections")
    .select("connection_id, access_token, institution_name")
    .eq("user_id", USER_ID)
    .eq("connection_type", "investment")
    .eq("status", "active");

  if (error) throw new Error(`Failed to load investment connections: ${error.message}`);
  return data ?? [];
}

async function fetchAllTransactions(accessToken, startDate, endDate) {
  const transactions = [];
  let accounts = [];
  let securities = [];
  let total = Infinity;

  while (transactions.length < total) {
    const res = await plaidClient.investmentsTransactionsGet({
      access_token: accessToken,
      start_date: startDate,
      end_date: endDate,
      options: { count: PAGE_SIZE, offset: transactions.length },
    });
    total = res.data.total_investment_transactions;
    accounts = res.data.accounts;
    securities = securities.concat(res.data.securities);
    transactions.push(...res.data.investment_transactions);
    if (res.data.investment_transactions.length === 0) break;
  }

  return { transactions, accounts, securities };
}

async function main() {
  if (!USER_ID) throw new Error("SUPABASE_USER_ID is not set");

  const endDate = isoDate(new Date());
  const startDate = backfill
    ? BACKFILL_START
    : isoDate(new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000));

  console.log(`Syncing investment transactions ${startDate} to ${endDate}${dryRun ? " (dry run)" : ""}`);

  const connections = await loadInvestmentConnections();
  console.log(`Found ${connections.length} active investment connection(s)`);
  if (connections.length === 0) return;

  const nameToId = await loadInvestmentAccountIds(supabase, USER_ID);

  // security_id is added by sql/03_investments.sql. Only send it
  // once that column exists, so this sync keeps working before the SQL runs.
  const { error: probeError } = await supabase
    .from("fct_investment_transactions")
    .select("security_id")
    .limit(1);
  const hasSecurityId = !probeError;
  if (!hasSecurityId) console.log("security_id column not found; syncing without it");

  let upserted = 0;
  const errors = [];
  const unrecognized = [];

  for (const conn of connections) {
    try {
      const { transactions, accounts, securities } = await fetchAllTransactions(
        conn.access_token,
        startDate,
        endDate
      );
      const plaidToDb = mapPlaidAccounts(accounts, nameToId, conn.institution_name);
      const securityById = new Map(securities.map((s) => [s.security_id, s]));

      for (const a of accounts) {
        if (!plaidToDb.has(a.account_id)) console.log(`  Skipping unmapped account: ${a.name}`);
      }

      const rows = [];
      for (const t of transactions) {
        const accountId = plaidToDb.get(t.account_id);
        if (!accountId) continue;

        const flowClass = classifyInvestmentTransaction(t);
        if (flowClass === "other") {
          // No name or amount: GitHub keeps these logs
          unrecognized.push(`${conn.institution_name} ${t.date} ${t.type}/${t.subtype}`);
        }
        const security = t.security_id ? securityById.get(t.security_id) : null;

        rows.push({
          user_id: USER_ID,
          account_id: accountId,
          plaid_investment_transaction_id: t.investment_transaction_id,
          transaction_date: t.date,
          amount: Math.round(normalizeAmount(t.amount) * 100) / 100,
          plaid_type: t.type,
          plaid_subtype: t.subtype,
          flow_class: flowClass,
          name: t.name,
          security_name: security?.name ?? null,
          ticker: security?.ticker_symbol ?? null,
          ...(hasSecurityId ? { security_id: t.security_id ?? null } : {}),
          quantity: t.quantity,
          price: t.price,
          fees: t.fees,
          source: "plaid",
        });
      }

      console.log(`  ${conn.institution_name}: ${transactions.length} fetched, ${rows.length} mapped`);
      if (rows.length === 0) {
        if (!dryRun) await recordSyncSuccess(supabase, conn.connection_id);
        continue;
      }

      if (dryRun) {
        for (const r of rows) {
          console.log(`    ${r.transaction_date} ${r.flow_class.padEnd(12)} ${String(r.amount).padStart(12)}  ${r.name}`);
        }
        continue;
      }

      // Upsert on the Plaid id: a re-run updates rows instead of duplicating
      // them, and a corrected classification overwrites the old one.
      const { error } = await supabase
        .from("fct_investment_transactions")
        .upsert(rows, { onConflict: "plaid_investment_transaction_id" });
      if (error) {
        errors.push(`${conn.institution_name}: ${error.message}`);
      } else {
        upserted += rows.length;
        await recordSyncSuccess(supabase, conn.connection_id);
      }
    } catch (err) {
      if (!dryRun) await recordSyncError(supabase, conn.connection_id, err);
      const msg = err.response?.data?.error_message ?? err.message;
      console.error(`  ${conn.institution_name} error: ${msg}`);
      errors.push(`${conn.institution_name}: ${msg}`);
    }
  }

  if (unrecognized.length > 0) {
    console.log(`\n${unrecognized.length} transaction(s) stored as 'other' (not counted as deposits or withdrawals):`);
    for (const u of unrecognized) console.log(`  ${u}`);
  }

  console.log(`\nSync complete: ${upserted} row(s) upserted`);
  return errors;
}

// Records the run on sync_status (skipped on a dry run), then exits nonzero
// on any error so the workflow's failure step opens an issue.
async function finish(err) {
  if (!dryRun) await recordSyncRun(supabase, USER_ID, "investment_transactions", err);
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
