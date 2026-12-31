// Shared by the investment sync scripts: decides which dim_accounts row a
// Plaid investment account belongs to.
//
// Order of precedence:
//   1. PLAID_INVESTMENT_ACCOUNT_MAPPING (JSON: { "<plaid account_id>": <db account_id> })
//   2. A dim_accounts name (Northfield, Lakeside) found in the Plaid account's
//      name or official name
//   3. The connection's institution_name matching a dim_accounts name, when
//      that connection has exactly one account. Plaid names these accounts
//      things like "Brokerage Account - ****0000", so 2 often misses.

export const PLAID_INVESTMENT_ACCOUNT_NAMES = ["Northfield", "Lakeside"];

export async function loadInvestmentAccountIds(supabase, userId) {
  const { data, error } = await supabase
    .from("dim_accounts")
    .select("account_id, account_name")
    .eq("user_id", userId)
    .in("account_name", PLAID_INVESTMENT_ACCOUNT_NAMES);

  if (error) throw new Error(`Failed to load accounts: ${error.message}`);
  return new Map(data.map((a) => [a.account_name.toLowerCase(), a.account_id]));
}

function manualMapping() {
  if (!process.env.PLAID_INVESTMENT_ACCOUNT_MAPPING) return {};
  return JSON.parse(process.env.PLAID_INVESTMENT_ACCOUNT_MAPPING);
}

// plaidAccounts: the accounts array from any Plaid investments response.
// Returns Map<plaid account_id, db account_id> for the accounts it could map.
export function mapPlaidAccounts(plaidAccounts, nameToId, institutionName) {
  const manual = manualMapping();
  const result = new Map();

  for (const account of plaidAccounts) {
    if (manual[account.account_id]) {
      result.set(account.account_id, Number(manual[account.account_id]));
      continue;
    }

    const plaidName = `${account.name} ${account.official_name || ""}`.toLowerCase();
    for (const [dbName, dbId] of nameToId) {
      if (plaidName.includes(dbName)) {
        result.set(account.account_id, dbId);
        break;
      }
    }
  }

  const institutionId = institutionName ? nameToId.get(institutionName.toLowerCase()) : undefined;
  if (institutionId && plaidAccounts.length === 1 && !result.has(plaidAccounts[0].account_id)) {
    result.set(plaidAccounts[0].account_id, institutionId);
  }

  return result;
}
