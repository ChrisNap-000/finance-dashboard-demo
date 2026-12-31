// Monthly sync of Plaid investment balances into dim_starting_balances, plus
// a snapshot of every holding into fct_investment_holdings_snapshot (and its
// security into dim_securities).
//
// Usage:
//   node scripts/sync-investment-balances.mjs            write balances and holdings
//   node scripts/sync-investment-balances.mjs --dry-run  print balances and holdings, write nothing
// Locally: node --env-file=.env.local scripts/sync-investment-balances.mjs ...
//
// The holdings step never blocks the balance step: if the holdings tables
// don't exist yet (sql/03_investments.sql not run) or a write
// fails, it logs a warning and the balance sync carries on as before.
import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { createClient } from "@supabase/supabase-js";
import { loadInvestmentAccountIds, mapPlaidAccounts } from "./lib/investment-account-mapping.mjs";
import { plaidErrorFrom, recordSyncError, recordSyncSuccess } from "./lib/connection-status.mjs";
import { recordSyncRun } from "./lib/sync-status.mjs";

const dryRun = process.argv.slice(2).includes("--dry-run");

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const plaidConfig = new Configuration({
  basePath: PlaidEnvironments.production,
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
      "PLAID-SECRET": process.env.PLAID_SECRET,
    },
  },
});
const plaidClient = new PlaidApi(plaidConfig);

const USER_ID = process.env.SUPABASE_USER_ID;

async function loadInvestmentTokens() {
  const { data, error } = await supabase
    .from("plaid_connections")
    .select("connection_id, access_token, institution_name")
    .eq("user_id", USER_ID)
    .eq("connection_type", "investment")
    .eq("status", "active");

  if (error) throw new Error(`Failed to load investment tokens: ${error.message}`);
  return data ?? [];
}

// Holdings rows for the mapped accounts, plus the securities they use.
function buildHoldingRows(data, plaidToDb, recordedDate) {
  const securityById = new Map(data.securities.map((s) => [s.security_id, s]));
  const usedSecurityIds = new Set();
  const round2 = (n) => Math.round(n * 100) / 100;

  // A brokerage can report one security more than once in an account (e.g.
  // separate lots, or settled and unsettled shares). The snapshot keeps one
  // row per account + security, so those are added together. Cost basis is
  // only kept when every part reports it.
  const byKey = new Map();
  for (const h of data.holdings) {
    const accountId = plaidToDb.get(h.account_id);
    if (!accountId) continue;
    usedSecurityIds.add(h.security_id);
    const key = `${accountId}:${h.security_id}`;
    const value = h.institution_value ?? 0;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        user_id: USER_ID,
        account_id: accountId,
        security_id: h.security_id,
        snapshot_date: recordedDate,
        quantity: h.quantity ?? 0,
        price: h.institution_price,
        value,
        cost_basis: h.cost_basis ?? null,
        parts: 1,
      });
      continue;
    }
    prev.quantity += h.quantity ?? 0;
    prev.value += value;
    prev.cost_basis = prev.cost_basis != null && h.cost_basis != null ? prev.cost_basis + h.cost_basis : null;
    prev.parts += 1;
  }

  const holdings = [...byKey.values()].map(({ parts, ...row }) => {
    if (parts > 1) {
      const t = securityById.get(row.security_id)?.ticker_symbol ?? row.security_id;
      console.log(`  Combined ${parts} rows for ${t} in account ${row.account_id}`);
    }
    return {
      ...row,
      value: round2(row.value),
      cost_basis: row.cost_basis != null ? round2(row.cost_basis) : null,
    };
  });

  const securities = [...usedSecurityIds].map((id) => {
    const s = securityById.get(id);
    return {
      security_id: id,
      user_id: USER_ID,
      ticker: s?.ticker_symbol ?? null,
      name: s?.name ?? null,
      security_type: s?.type ?? null,
      is_cash_equivalent: Boolean(s?.is_cash_equivalent),
    };
  });

  return { holdings, securities, securityById };
}

function printHoldings(institution, data, holdings, securityById) {
  const accountName = new Map(data.accounts.map((a) => [a.account_id, a.name]));
  console.log(`  ${institution}: ${data.holdings.length} holding(s), ${holdings.length} in mapped accounts`);
  for (const h of data.holdings) {
    const s = securityById.get(h.security_id);
    console.log(
      [
        "   ",
        (accountName.get(h.account_id) ?? h.account_id).padEnd(28),
        String(s?.ticker_symbol ?? "-").padEnd(8),
        String(s?.type ?? "-").padEnd(12),
        `cash_eq=${Boolean(s?.is_cash_equivalent)}`.padEnd(14),
        `qty=${h.quantity}`.padEnd(18),
        `price=${h.institution_price}`.padEnd(16),
        `value=${h.institution_value}`.padEnd(18),
        `cost_basis=${h.cost_basis ?? "none"}`,
        ` security_id=${h.security_id}`,
        ` ${s?.name ?? ""}`,
      ].join(" ")
    );
  }
}

// Returns a warning string on failure instead of throwing.
async function writeHoldings(institution, holdings, securities) {
  if (holdings.length === 0) return null;
  const { error: secError } = await supabase
    .from("dim_securities")
    .upsert(securities, { onConflict: "security_id" });
  if (secError) return `${institution} securities: ${secError.message}`;

  // Upsert on (account, security, date): a re-run in the same month updates
  // the snapshot instead of duplicating it.
  const { error } = await supabase
    .from("fct_investment_holdings_snapshot")
    .upsert(holdings, { onConflict: "account_id,security_id,snapshot_date" });
  if (error) return `${institution} holdings: ${error.message}`;

  console.log(`  Saved ${holdings.length} holding(s) for ${institution}`);
  return null;
}

async function main() {
  console.log(`Starting monthly investment balance sync...${dryRun ? " (dry run)" : ""}`);

  const investmentTokens = await loadInvestmentTokens();
  console.log(`Found ${investmentTokens.length} active investment connection(s)`);

  if (investmentTokens.length === 0) {
    console.log("No active investment connections. Exiting.");
    return;
  }

  const nameToId = await loadInvestmentAccountIds(supabase, USER_ID);

  const now = new Date();
  const firstDayCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const recordedDate = firstDayCurrentMonth.toISOString().split("T")[0];

  console.log(`Recording balances as of ${recordedDate}`);

  let inserted = 0;
  const errors = [];
  const holdingWarnings = [];

  for (const { connection_id: connectionId, access_token: token, institution_name } of investmentTokens) {
    try {
      const response = await plaidClient.investmentsHoldingsGet({
        access_token: token,
      });
      const plaidToDb = mapPlaidAccounts(response.data.accounts, nameToId, institution_name);

      for (const account of response.data.accounts) {
        const dbAccountId = plaidToDb.get(account.account_id) ?? null;

        if (!dbAccountId) {
          console.log(`  Skipping unmapped account: ${account.name}`);
          continue;
        }

        const balance = account.balances.current || 0;

        if (dryRun) {
          console.log(`  Would record ${account.name} (account ${dbAccountId}): $${balance.toFixed(2)}`);
          continue;
        }

        const { data: existing } = await supabase
          .from("dim_starting_balances")
          .select("starting_balance_id")
          .eq("account_id", dbAccountId)
          .eq("recorded_date", recordedDate)
          .eq("user_id", USER_ID)
          .limit(1);

        if (existing && existing.length > 0) {
          console.log(`  Balance already exists for account ${dbAccountId} on ${recordedDate}, skipping`);
          continue;
        }

        const { error } = await supabase
          .from("dim_starting_balances")
          .insert({
            account_id: dbAccountId,
            balance,
            recorded_date: recordedDate,
            notes: "Plaid auto-sync",
            user_id: USER_ID,
          });

        if (error) {
          console.error(`  Error inserting balance for ${account.name}: ${error.message}`);
        } else {
          // No amount: GitHub keeps these logs
          console.log(`  Inserted balance for ${account.name}`);
          inserted++;
        }
      }

      // Holdings: separate from the balance step so a problem here never
      // stops balances from being recorded.
      try {
        const { holdings, securities, securityById } = buildHoldingRows(response.data, plaidToDb, recordedDate);
        if (dryRun) {
          printHoldings(institution_name, response.data, holdings, securityById);
        } else {
          const warning = await writeHoldings(institution_name, holdings, securities);
          if (warning) holdingWarnings.push(warning);
        }
      } catch (err) {
        holdingWarnings.push(`${institution_name} holdings: ${err.message}`);
      }
      if (!dryRun) await recordSyncSuccess(supabase, connectionId);
    } catch (err) {
      if (!dryRun) await recordSyncError(supabase, connectionId, err);
      const plaidError = plaidErrorFrom(err);
      const msg = plaidError
        ? `Token error (${institution_name}): ${plaidError.code} — ${plaidError.message}`
        : `Token error (${institution_name}): ${err.message}`;
      console.error(`  ${msg}`);
      errors.push(msg);
    }
  }

  console.log(`\nSync complete: ${inserted} balances inserted`);
  if (holdingWarnings.length > 0) {
    console.warn(
      `Holdings not saved (balances are unaffected; run sql/03_investments.sql if the tables are missing): ${holdingWarnings.join("; ")}`
    );
  }
  return errors;
}

// Records the run on sync_status (skipped on a dry run), then exits nonzero
// on any error so the workflow's failure step opens an issue.
async function finish(err) {
  if (!dryRun) await recordSyncRun(supabase, USER_ID, "investment_balances", err);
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
