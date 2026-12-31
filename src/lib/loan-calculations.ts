import type { Loan, LoanTransaction } from "@/lib/queries/loans";

export interface LoanSummary {
  original_balance: number;
  interest_rate: number;
  term_months: number;
  term_display: string;
  minimum_payment: number;
  total_interest_paid: number;
  total_principal_paid: number;
  total_interest_over_life: number;
  est_months_remaining: number | null;
  est_remaining_display: string;
  remaining_balance: number;
}

export interface PaymentDetail {
  payment_number: number;
  payment_date: string;
  account_name: string;
  interest_paid: number;
  principal_paid: number;
  is_pending: boolean;
}

function formatYearsMonths(totalMonths: number): string {
  const years = Math.floor(totalMonths / 12);
  const months = Math.round(totalMonths % 12);
  if (years === 0) return `${months} months`;
  if (months === 0) return `${years} years`;
  return `${years} years ${months} months`;
}

export function computeLoanSummary(
  loan: Loan,
  transactions: LoanTransaction[]
): LoanSummary {
  const monthlyRate = loan.interest_rate / 12 / 100;

  // Minimum monthly payment: PMT formula
  let minimumPayment = 0;
  if (monthlyRate > 0 && loan.term_months > 0) {
    const factor = Math.pow(1 + monthlyRate, loan.term_months);
    minimumPayment = (loan.balance * monthlyRate * factor) / (factor - 1);
  } else if (loan.term_months > 0) {
    minimumPayment = loan.balance / loan.term_months;
  }

  // Total interest over life if paid on schedule
  const totalInterestOverLife =
    minimumPayment * loan.term_months - loan.balance;

  // Iterate through actual payments to compute interest/principal split
  let remainingPrincipal = loan.balance;
  let totalInterestPaid = 0;
  let totalPrincipalPaid = 0;

  // Sort transactions oldest first for correct amortization
  const sorted = [...transactions].sort(
    (a, b) => a.transaction_date.localeCompare(b.transaction_date)
  );

  for (const txn of sorted) {
    const payment = Math.abs(txn.amount);
    const interestThisPeriod = remainingPrincipal * monthlyRate;
    let principalThisPeriod = payment - interestThisPeriod;

    if (principalThisPeriod < 0) {
      principalThisPeriod = 0;
    }

    totalInterestPaid += Math.min(interestThisPeriod, payment);
    totalPrincipalPaid += principalThisPeriod;
    remainingPrincipal -= principalThisPeriod;

    if (remainingPrincipal < 0) remainingPrincipal = 0;
  }

  // Estimated months remaining using NPER formula
  let estMonthsRemaining: number | null = null;
  if (remainingPrincipal > 0 && minimumPayment > 0 && monthlyRate > 0) {
    const ratio =
      1 - (monthlyRate * remainingPrincipal) / minimumPayment;
    if (ratio > 0) {
      estMonthsRemaining = Math.round(
        -Math.log(ratio) / Math.log(1 + monthlyRate)
      );
    }
  } else if (remainingPrincipal > 0 && minimumPayment > 0) {
    estMonthsRemaining = Math.round(remainingPrincipal / minimumPayment);
  }

  return {
    original_balance: loan.balance,
    interest_rate: loan.interest_rate,
    term_months: loan.term_months,
    term_display: formatYearsMonths(loan.term_months),
    minimum_payment: Math.round(minimumPayment * 100) / 100,
    total_interest_paid: Math.round(totalInterestPaid * 100) / 100,
    total_principal_paid: Math.round(totalPrincipalPaid * 100) / 100,
    total_interest_over_life: Math.round(totalInterestOverLife * 100) / 100,
    est_months_remaining: estMonthsRemaining,
    est_remaining_display: estMonthsRemaining
      ? formatYearsMonths(estMonthsRemaining)
      : "—",
    remaining_balance: Math.round(remainingPrincipal * 100) / 100,
  };
}

export function computePaymentDetails(
  loan: Loan,
  transactions: LoanTransaction[]
): PaymentDetail[] {
  const monthlyRate = loan.interest_rate / 12 / 100;
  let remainingPrincipal = loan.balance;

  const sorted = [...transactions].sort(
    (a, b) => a.transaction_date.localeCompare(b.transaction_date)
  );

  return sorted.map((txn, i) => {
    const payment = Math.abs(txn.amount);
    const interestThisPeriod = remainingPrincipal * monthlyRate;
    let principalThisPeriod = payment - interestThisPeriod;

    if (principalThisPeriod < 0) principalThisPeriod = 0;

    remainingPrincipal -= principalThisPeriod;
    if (remainingPrincipal < 0) remainingPrincipal = 0;

    return {
      payment_number: i + 1,
      payment_date: txn.transaction_date,
      account_name: txn.account_name,
      interest_paid: Math.round(Math.min(interestThisPeriod, payment) * 100) / 100,
      principal_paid: Math.round(principalThisPeriod * 100) / 100,
      is_pending: txn.is_pending,
    };
  });
}
