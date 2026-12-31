import type { SupabaseClient } from "@supabase/supabase-js";

export interface Loan {
  id: number;
  loan_name: string;
  loan_type: string;
  is_mortgage: boolean;
  balance: number;
  interest_rate: number;
  term_months: number;
  is_active: boolean;
  total_paid: number;
  remaining_balance: number;
}

export interface LoanTransaction {
  transaction_id: number;
  transaction_date: string;
  account_name: string;
  transaction_type: string;
  vendor_name: string | null;
  amount: number;
  category: string | null;
  notes: string | null;
  is_pending: boolean;
}

export async function fetchActiveLoans(
  supabase: SupabaseClient,
  includePending: boolean,
  loanType?: string
): Promise<Loan[]> {
  const { data, error } = await supabase.rpc("get_active_loans", {
    p_loan_type: loanType ?? null,
    p_include_pending: includePending,
  });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    loan_name: r.loan_name as string,
    loan_type: r.loan_type as string,
    is_mortgage: r.is_mortgage as boolean,
    balance: Number(r.balance),
    interest_rate: Number(r.interest_rate),
    term_months: Number(r.term_months),
    is_active: r.is_active as boolean,
    total_paid: Number(r.total_paid),
    remaining_balance: Number(r.remaining_balance),
  }));
}

export async function fetchLoanTransactions(
  supabase: SupabaseClient,
  loanId: number,
  includePending: boolean
): Promise<LoanTransaction[]> {
  const { data, error } = await supabase.rpc("get_loan_transactions", {
    p_loan_id: loanId,
    p_include_pending: includePending,
  });
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    transaction_id: Number(r.transaction_id),
    transaction_date: r.transaction_date as string,
    account_name: r.account_name as string,
    transaction_type: r.transaction_type as string,
    vendor_name: (r.vendor_name as string) ?? null,
    amount: Number(r.amount),
    category: (r.category as string) ?? null,
    notes: (r.notes as string) ?? null,
    is_pending: Boolean(r.is_pending),
  }));
}

export async function updateTransactionLoanId(
  supabase: SupabaseClient,
  transactionId: number,
  loanId: number | null
): Promise<void> {
  const { error } = await supabase.rpc("update_transaction_loan_id", {
    p_transaction_id: transactionId,
    p_loan_id: loanId,
  });
  if (error) throw error;
}
