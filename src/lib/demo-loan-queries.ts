import type { Loan, LoanTransaction } from "@/lib/queries/loans";

interface DemoLoan {
  id: number;
  loan_name: string;
  loan_type: string;
  is_mortgage: boolean;
  balance: number;
  interest_rate: number;
  term_months: number;
  is_active: boolean;
}

interface DemoTransaction {
  transaction_date: string;
  account_id: number;
  transaction_type: string;
  vendor_name: string | null;
  amount: number;
  category: string | null;
  notes: string | null;
  loan_id: number | null;
}

interface DemoAccount {
  id: number;
  account_name: string;
}

let loansCache: DemoLoan[] | null = null;
let txnsCache: DemoTransaction[] | null = null;
let accountsCache: DemoAccount[] | null = null;

async function loadLoans(): Promise<DemoLoan[]> {
  if (loansCache) return loansCache;
  const res = await fetch("/data/demo_loans.json");
  loansCache = await res.json();
  return loansCache!;
}

async function loadTransactions(): Promise<DemoTransaction[]> {
  if (txnsCache) return txnsCache;
  const res = await fetch("/data/demo_transactions.json");
  txnsCache = await res.json();
  return txnsCache!;
}

async function loadAccounts(): Promise<DemoAccount[]> {
  if (accountsCache) return accountsCache;
  const res = await fetch("/data/demo_accounts.json");
  accountsCache = await res.json();
  return accountsCache!;
}

export async function loadDemoActiveLoans(
  loanType?: string
): Promise<Loan[]> {
  const [loans, txns] = await Promise.all([loadLoans(), loadTransactions()]);

  return loans
    .filter((l) => l.is_active && (!loanType || l.loan_type === loanType))
    .map((l) => {
      const payments = txns.filter((t) => t.loan_id === l.id);
      const totalPaid = payments.reduce(
        (sum, t) => sum + Math.abs(t.amount),
        0
      );
      return {
        id: l.id,
        loan_name: l.loan_name,
        loan_type: l.loan_type,
        is_mortgage: l.is_mortgage,
        balance: l.balance,
        interest_rate: l.interest_rate,
        term_months: l.term_months,
        is_active: l.is_active,
        total_paid: totalPaid,
        remaining_balance: l.balance - totalPaid,
      };
    });
}

export async function loadDemoLoanTransactions(
  loanId: number
): Promise<LoanTransaction[]> {
  const [txns, accounts] = await Promise.all([
    loadTransactions(),
    loadAccounts(),
  ]);

  const accountMap = new Map(accounts.map((a) => [a.id, a.account_name]));

  return txns
    .filter((t) => t.loan_id === loanId)
    .sort(
      (a, b) =>
        new Date(b.transaction_date).getTime() -
        new Date(a.transaction_date).getTime()
    )
    .map((t, i) => ({
      transaction_id: i + 1000,
      transaction_date: t.transaction_date,
      account_name: accountMap.get(t.account_id) ?? "Unknown",
      transaction_type: t.transaction_type,
      vendor_name: t.vendor_name,
      amount: t.amount,
      category: t.category,
      notes: t.notes,
      // Demo data is all posted.
      is_pending: false,
    }));
}
