"use client";

import { LoanPageLayout } from "@/components/loans/loan-page-layout";
import { Home } from "lucide-react";

export default function MortgagePage() {
  return (
    <LoanPageLayout
      title="Mortgage"
      loanType="mortgage"
      filterFn={(loan) => loan.is_mortgage}
      emptyMessage="No active mortgages. Add a mortgage in Supabase to track payments and remaining balance here."
      emptyIcon={<Home className="h-6 w-6 text-muted-foreground" />}
    />
  );
}
