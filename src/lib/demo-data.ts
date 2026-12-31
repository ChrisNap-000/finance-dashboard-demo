import type { AccountBalances, AccountNameMap } from "@/types/account";

interface DemoAccount {
  id: number;
  account_name: string;
  account_type: string;
  user_id: string;
}

interface DemoTransaction {
  transaction_date: string;
  account_id: number;
  transaction_type: string;
  vendor_name: string | null;
  amount: number;
  category: string | null;
  check_number: string | null;
  notes: string | null;
  user_id: string;
}

interface DemoBalance {
  account_id: number;
  balance: number;
  recorded_date: string;
  notes: string | null;
  user_id: string;
}

let accountsCache: DemoAccount[] | null = null;
let transactionsCache: DemoTransaction[] | null = null;
let balancesCache: DemoBalance[] | null = null;

async function loadAccounts(): Promise<DemoAccount[]> {
  if (accountsCache) return accountsCache;
  const res = await fetch("/data/demo_accounts.json");
  accountsCache = await res.json();
  return accountsCache!;
}

async function loadTransactionsRaw(): Promise<DemoTransaction[]> {
  if (transactionsCache) return transactionsCache;
  const res = await fetch("/data/demo_transactions.json");
  transactionsCache = await res.json();
  return transactionsCache!;
}

async function loadBalancesRaw(): Promise<DemoBalance[]> {
  if (balancesCache) return balancesCache;
  const res = await fetch("/data/demo_starting_balances.json");
  balancesCache = await res.json();
  return balancesCache!;
}

export async function loadDemoAccountBalances(): Promise<AccountBalances> {
  const [accounts, transactions, balances] = await Promise.all([
    loadAccounts(),
    loadTransactionsRaw(),
    loadBalancesRaw(),
  ]);

  const result: AccountBalances = {};

  for (const account of accounts) {
    const accountBalances = balances
      .filter((b) => b.account_id === account.id)
      .sort(
        (a, b) =>
          new Date(b.recorded_date).getTime() -
          new Date(a.recorded_date).getTime()
      );

    if (accountBalances.length === 0) continue;

    const latestSeed = accountBalances[0];
    const seedDate = latestSeed.recorded_date;

    const postSeedSum = transactions
      .filter(
        (t) =>
          t.account_id === account.id && t.transaction_date > seedDate
      )
      .reduce((sum, t) => sum + t.amount, 0);

    result[account.account_name] = latestSeed.balance + postSeedSum;
  }

  return result;
}

export async function loadDemoAccountNames(): Promise<AccountNameMap> {
  const accounts = await loadAccounts();
  const result: AccountNameMap = {};
  for (const a of accounts) {
    result[a.account_name] = a.id;
  }
  return result;
}

export async function loadDemoInvestmentBalances(): Promise<
  { account_id: number; account_name: string; balance: number; recorded_date: string }[]
> {
  const [accounts, balances] = await Promise.all([
    loadAccounts(),
    loadBalancesRaw(),
  ]);

  const accountMap = new Map(accounts.map((a) => [a.id, a.account_name]));
  const investmentIds = [5, 6, 7];

  return balances
    .filter((b) => investmentIds.includes(b.account_id))
    .map((b) => ({
      account_id: b.account_id,
      account_name: accountMap.get(b.account_id) ?? "Unknown",
      balance: b.balance,
      recorded_date: b.recorded_date,
    }))
    .sort(
      (a, b) =>
        new Date(a.recorded_date).getTime() -
        new Date(b.recorded_date).getTime()
    );
}
