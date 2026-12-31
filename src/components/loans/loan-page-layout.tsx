"use client";

import { useState } from "react";
import { useActiveLoans, useLoanTransactions } from "@/hooks/use-loans";
import { computeLoanSummary, computePaymentDetails } from "@/lib/loan-calculations";
import { formatCurrency, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingBadge } from "@/components/pending-badge";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Loan } from "@/lib/queries/loans";

interface LoanPageLayoutProps {
  title: string;
  loanType: string;
  filterFn?: (loan: Loan) => boolean;
  emptyMessage: string;
  emptyIcon: React.ReactNode;
}

function LoanCardContent({ loan }: { loan: Loan }) {
  const [expanded, setExpanded] = useState(false);
  const { data: transactions } = useLoanTransactions(loan.id);

  const txns = transactions ?? [];
  const summary = computeLoanSummary(loan, txns);
  const paymentDetails = expanded ? computePaymentDetails(loan, txns) : [];

  return (
    <Card>
      <CardHeader
        className="cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center justify-between max-sm:flex-col max-sm:items-start max-sm:gap-1">
          <div className="flex items-center gap-2">
            {expanded ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
            <CardTitle className="text-base">{loan.loan_name}</CardTitle>
            <Badge variant="outline" className="text-xs">
              {loan.is_mortgage ? "Mortgage" : "Loan"}
            </Badge>
          </div>
          <span className="text-lg font-bold text-foreground max-sm:pl-6">
            {formatCurrency(summary.remaining_balance)}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              remaining
            </span>
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Original Balance</p>
            <p className="text-sm font-medium">
              {formatCurrency(summary.original_balance)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Interest Rate</p>
            <p className="text-sm font-medium">{summary.interest_rate}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Term</p>
            <p className="text-sm font-medium">{summary.term_display}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Minimum Payment</p>
            <p className="text-sm font-medium">
              {formatCurrency(summary.minimum_payment)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Interest Paid</p>
            <p className="text-sm font-medium text-finance-red">
              {formatCurrency(summary.total_interest_paid)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Principal Paid</p>
            <p className="text-sm font-medium text-finance-green-light">
              {formatCurrency(summary.total_principal_paid)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              Total Interest Over Life
            </p>
            <p className="text-sm font-medium">
              {formatCurrency(summary.total_interest_over_life)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Est. Remaining</p>
            <p className="text-sm font-medium">
              {summary.est_remaining_display}
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Progress</span>
            <span>
              {loan.balance > 0
                ? (
                    (summary.total_principal_paid / loan.balance) *
                    100
                  ).toFixed(1)
                : 0}
              %
            </span>
          </div>
          <div className="h-2 rounded-full bg-secondary">
            <div
              className="h-2 rounded-full bg-finance-green"
              style={{
                width: `${
                  loan.balance > 0
                    ? Math.min(
                        (summary.total_principal_paid / loan.balance) * 100,
                        100
                      )
                    : 0
                }%`,
              }}
            />
          </div>
        </div>

        {expanded && (
          <div className="border-t border-border pt-4">
            <h4 className="mb-2 text-sm font-semibold">Payment History</h4>
            {paymentDetails.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No payments recorded yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="max-sm:hidden">#</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="max-sm:hidden">Account</TableHead>
                    <TableHead className="text-right">Interest<span className="max-sm:hidden"> Paid</span></TableHead>
                    <TableHead className="text-right">Principal<span className="max-sm:hidden"> Paid</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paymentDetails.map((p) => (
                    <TableRow key={p.payment_number}>
                      <TableCell className="text-muted-foreground max-sm:hidden">
                        {p.payment_number}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(p.payment_date)}
                        {p.is_pending && <PendingBadge />}
                        <span className="block text-xs text-muted-foreground sm:hidden">{p.account_name}</span>
                      </TableCell>
                      <TableCell className="max-sm:hidden">{p.account_name}</TableCell>
                      <TableCell className="text-right tabular-nums text-finance-red">
                        {formatCurrency(p.interest_paid)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-finance-green-light">
                        {formatCurrency(p.principal_paid)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function LoanPageLayout({
  title,
  loanType,
  filterFn,
  emptyMessage,
  emptyIcon,
}: LoanPageLayoutProps) {
  const { data: allLoans, isLoading } = useActiveLoans(loanType);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const loans = filterFn
    ? (allLoans ?? []).filter(filterFn)
    : (allLoans ?? []);

  if (loans.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <Card className="max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
              {emptyIcon}
            </div>
            <CardTitle>{title}</CardTitle>
          </CardHeader>
          <CardContent className="text-center text-sm text-muted-foreground">
            {emptyMessage}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {loans.map((loan) => (
        <LoanCardContent key={loan.id} loan={loan} />
      ))}
    </div>
  );
}
