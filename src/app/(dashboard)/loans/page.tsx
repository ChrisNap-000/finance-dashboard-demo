"use client";

import { LoanPageLayout } from "@/components/loans/loan-page-layout";
import { Landmark } from "lucide-react";

export default function LoansPage() {
  return (
    <LoanPageLayout
      title="Loans"
      loanType="loan"
      filterFn={(loan) => !loan.is_mortgage}
      emptyMessage="No active loans. Add loans in Supabase to track payments and remaining balances here."
      emptyIcon={<Landmark className="h-6 w-6 text-muted-foreground" />}
    />
  );
}
