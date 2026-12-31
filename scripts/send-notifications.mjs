// Sends push notifications to the owner's devices, after each sync
// (.github/workflows/send-notifications.yml). What to send is decided in
// src/lib/notifications.ts; this file loads the data and records what was sent.
//
//   node scripts/send-notifications.mjs            send what is due
//   node scripts/send-notifications.mjs --dry-run  only say what would be sent
//
// GitHub keeps these logs, so they never include names, amounts or messages.

import { createClient } from "@supabase/supabase-js";
import { MANUAL_CONTRIBUTION_ACCOUNTS } from "../src/config/constants.ts";
import {
  DEFAULT_SETTINGS,
  budgetAlerts,
  budgetMonths,
  buildMessages,
  connectionAlerts,
  dueAlerts,
  fixedConnectionKeys,
  localToday,
  newRecordAlerts,
  newRecordsSince,
  retirementAlerts,
  subscriptionAlerts,
  suspiciousAlerts,
} from "../src/lib/notifications.ts";
import { sendPush, vapidKeys } from "../src/lib/push.ts";
import { fetchAll } from "../src/lib/queries/fetch-all.ts";
import { applyExclusions, detectRecurringCharges } from "../src/lib/recurring-charges.ts";

const USER_ID = process.env.SUPABASE_USER_ID;
const DRY_RUN = process.argv.includes("--dry-run");

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** The rows of a query, or an error that says which one failed. */
async function load(what, query) {
  const { data, error } = await query;
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data;
}

// The service role key skips row-level security, so every query filters by user
const mine = (table, columns) => supabase.from(table).select(columns).eq("user_id", USER_ID);

/** Rows a sync added since a time. Hand-entered ones don't count. */
async function countNewRecords(since) {
  const added = async (table, onlyPlaid) => {
    const { count, error } = await onlyPlaid(
      supabase
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq("user_id", USER_ID)
        .gt("inserted_at", since.toISOString())
    );
    if (error) throw new Error(`Could not count new rows in ${table}: ${error.message}`);
    return count ?? 0;
  };
  const [bank, investment] = await Promise.all([
    added("fct_transactions", (q) => q.not("plaid_transaction_id", "is", null)),
    added("fct_investment_transactions", (q) => q.eq("source", "plaid")),
  ]);
  return { bank, investment };
}

/** Accounts Plaid can't read, with the date of their newest balance. */
async function loadManualAccounts() {
  const accounts = await load(
    "accounts",
    mine("dim_accounts", "account_id, account_name").in("account_name", [...MANUAL_CONTRIBUTION_ACCOUNTS])
  );
  return Promise.all(
    accounts.map(async (a) => {
      const [newest] = await load(
        "balances",
        mine("dim_starting_balances", "recorded_date")
          .eq("account_id", a.account_id)
          .order("recorded_date", { ascending: false })
          .limit(1)
      );
      return { name: a.account_name, lastRecorded: newest?.recorded_date ?? null };
    })
  );
}

async function loadConnections() {
  const rows = await load(
    "connections",
    mine(
      "plaid_connections",
      "connection_id, institution_name, connection_type, status, inserted_at, last_synced_at, last_error_code, last_error_message, last_error_at"
    )
  );
  return rows.map(({ connection_id, ...c }) => ({ id: connection_id, ...c }));
}

/** A month's (YYYY-MM) budgets and spending. Posted transactions only: pending amounts can still change. */
async function loadBudgets(yearMonth) {
  const [year, month] = yearMonth.split("-").map(Number);
  const rows = await load(
    "budgets",
    supabase.rpc("get_budget_vs_actual", {
      p_year: year,
      p_month: month,
      p_include_pending: false,
      p_user_id: USER_ID,
    })
  );
  return rows.map((r) => ({
    category: r.category,
    budget_amount: r.budget_amount === null ? null : Number(r.budget_amount),
    spent: Number(r.spent),
  }));
}

/** Every transaction with the user's edits applied, pending ones included. */
async function loadTransactions() {
  const rows = await fetchAll((from, to) =>
    supabase.rpc("get_user_transactions", { p_user_id: USER_ID }).order("transaction_id").range(from, to)
  );
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}

/** Transactions marked "not a subscription". */
async function loadExclusions() {
  const rows = await fetchAll((from, to) =>
    mine("subscription_exclusions", "transaction_id").eq("is_excluded", true).order("transaction_id").range(from, to)
  );
  return rows.map((r) => r.transaction_id);
}

async function main() {
  if (!USER_ID) throw new Error("SUPABASE_USER_ID is not set");
  const keys = vapidKeys();
  if (!keys && !DRY_RUN) {
    console.log("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set, so notifications are not set up yet.");
    return;
  }

  // The start of the run, so rows added while it works are counted next time
  const now = new Date();
  const today = localToday(now);

  let devices = await load(
    "devices",
    mine("push_subscriptions", "push_subscription_id, endpoint, p256dh_key, auth_secret")
  );
  if (devices.length === 0 && !DRY_RUN) {
    console.log("No device has notifications on.");
    return;
  }

  const [settingsRows, logRows] = await Promise.all([
    load("settings", mine("notification_settings", "*")),
    // Paged: a row that is cut off would send its alert again
    fetchAll((from, to) => mine("notification_log", "alert_key, sent_at").order("notification_log_id").range(from, to)),
  ]);
  const settings = { ...DEFAULT_SETTINGS, ...settingsRows[0] };
  const sent = new Map(logRows.map((r) => [r.alert_key, new Date(r.sent_at)]));

  const [counts, connections, syncs, manualAccounts, budgets, transactions, exclusions] = await Promise.all([
    countNewRecords(newRecordsSince(sent, now)),
    loadConnections(),
    load("sync status", mine("sync_status", "sync_type, last_attempt_at, last_success_at, last_error")),
    loadManualAccounts(),
    Promise.all(budgetMonths(today).map(async (month) => ({ month, rows: await loadBudgets(month) }))),
    loadTransactions(),
    loadExclusions(),
  ]);

  // The same detection as the Subscriptions tab, with pending charges, so one
  // that already went through isn't announced as due
  const { charges } = applyExclusions(detectRecurringCharges(transactions, today).charges, transactions, exclusions);

  const connectionProblems = connectionAlerts(connections, syncs, now);
  const alerts = [
    ...newRecordAlerts(counts),
    ...budgets.flatMap(({ month, rows }) => budgetAlerts(rows, month, today, sent)),
    ...subscriptionAlerts(charges, today),
    ...suspiciousAlerts(transactions, charges, now),
    ...connectionProblems,
    ...retirementAlerts(manualAccounts, today),
  ];
  const messages = buildMessages(dueAlerts(alerts, settings, sent, now), settings.show_details);
  console.log(`${messages.length} notification(s) to send to ${devices.length} device(s)`);
  if (DRY_RUN) {
    for (const { message, alerts: group } of messages) console.log(`  ${message.tag}: ${group.length} alert(s)`);
    return;
  }

  const fixed = fixedConnectionKeys(sent, connectionProblems);
  if (fixed.length > 0) {
    await load(
      "fixed connections",
      supabase.from("notification_log").delete().eq("user_id", USER_ID).in("alert_key", fixed)
    );
  }

  let failures = 0;
  for (const { message, alerts: group } of messages) {
    const results = await Promise.all(devices.map((device) => sendPush(device, message, keys)));
    failures += results.filter((r) => r === "failed").length;

    const gone = devices.filter((_, i) => results[i] === "gone").map((d) => d.push_subscription_id);
    if (gone.length > 0) {
      await load(
        "expired devices",
        supabase.from("push_subscriptions").delete().eq("user_id", USER_ID).in("push_subscription_id", gone)
      );
      devices = devices.filter((d) => !gone.includes(d.push_subscription_id));
      console.log(`Removed ${gone.length} device(s) that turned notifications off`);
    }

    // Not logged if no device got it, so the next run tries again
    if (!results.includes("sent")) continue;
    await load(
      "the sent log",
      supabase.from("notification_log").upsert(
        group.map((a) => ({ user_id: USER_ID, alert_key: a.key, sent_at: now.toISOString() })),
        { onConflict: "user_id,alert_key" }
      )
    );
    console.log(`Sent ${message.tag}: ${group.length} alert(s)`);
  }
  if (failures > 0) throw new Error(`${failures} notification(s) could not be delivered`);
}

main().catch((err) => {
  console.error("Notifications failed:", err.message);
  process.exit(1);
});
