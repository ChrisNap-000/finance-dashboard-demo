"use client";

import { Fragment, useState } from "react";
import { cadenceLabel, chargeTransactionIds, type RecurringCharge } from "@/lib/recurring-charges";
import { useExcludeSubscription } from "@/hooks/use-recurring-charges";
import { TransactionTable } from "@/components/monthly-analysis/category-transactions-list";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, EyeOff } from "lucide-react";

function PriceChangeBadge({ charge }: { charge: RecurringCharge }) {
  const change = charge.priceChange;
  if (!change) return null;
  const up = change.to > change.from;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs",
        up ? "text-finance-red" : "text-finance-green-light"
      )}
      title={`${formatCurrency(change.from)} to ${formatCurrency(change.to)} on ${formatDate(change.date)}`}
    >
      {up ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
      {formatCurrency(Math.abs(change.to - change.from))}
    </span>
  );
}

interface RecurringChargesTableProps {
  charges: RecurringCharge[];
  /** False in demo mode, which can't save */
  canEdit: boolean;
}

export function RecurringChargesTable({ charges, canEdit }: RecurringChargesTableProps) {
  const exclude = useExcludeSubscription();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recurring Charges</CardTitle>
        <p className="text-xs text-muted-foreground">
          Same merchant, similar amount, on a regular schedule. Utilities are included even when the amount changes. Click a row to see its transactions.
          {canEdit && (
            <>
              {" "}
              Use <EyeOff className="inline h-3 w-3" aria-label="the hide button" />{" "}to take off anything that isn&apos;t a
              subscription.
            </>
          )}
        </p>
      </CardHeader>
      <CardContent>
        {exclude.error && (
          <p className="mb-2 text-sm text-destructive">Couldn&apos;t take it off the list: {exclude.error.message}</p>
        )}
        {charges.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No recurring charges to show. A charge needs at least three regular payments (two at the same price for schedules of 4 months or longer).
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead className="hidden md:table-cell">Account</TableHead>
                <TableHead className="hidden xl:table-cell">Category</TableHead>
                <TableHead className="hidden sm:table-cell">Schedule</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Per Month</TableHead>
                <TableHead className="hidden lg:table-cell">Last Charged</TableHead>
                <TableHead className="hidden lg:table-cell">Next Expected</TableHead>
                {canEdit && (
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {charges.map((c) => {
                const open = expanded.has(c.id);
                const lapsed = c.status === "lapsed";
                // Every past transaction, newest first
                const transactions = c.charges.flatMap((ch) => ch.transactions).reverse();
                return (
                  <Fragment key={c.id}>
                    <TableRow
                      className={cn("cursor-pointer", lapsed && "text-muted-foreground")}
                      onClick={() => toggle(c.id)}
                    >
                      <TableCell className="font-medium max-sm:w-full max-sm:whitespace-normal max-sm:wrap-anywhere">
                        <span className="flex items-center gap-1">
                          {open ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className="min-w-0">{c.vendor}</span>
                          {lapsed && (
                            <Badge variant="outline" className="ml-1 text-[10px] text-muted-foreground">
                              Stopped
                            </Badge>
                          )}
                        </span>
                        <p className="pl-5 text-xs font-normal text-muted-foreground sm:hidden">
                          {cadenceLabel(c.cadence)}
                          {lapsed ? ` · last ${formatDate(c.lastDate)}` : ` · next ${formatDate(c.nextExpectedDate)}`}
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{c.account}</TableCell>
                      <TableCell className="hidden xl:table-cell">{c.category ?? "—"}</TableCell>
                      <TableCell className="hidden sm:table-cell">{cadenceLabel(c.cadence)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <div className="flex flex-col items-end">
                          {formatCurrency(c.lastAmount)}
                          <PriceChangeBadge charge={c} />
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {formatCurrency(c.monthlyCost)}
                        {c.varies && <p className="text-xs text-muted-foreground">average</p>}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">{formatDate(c.lastDate)}</TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {lapsed ? "—" : formatDate(c.nextExpectedDate)}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground"
                            title="Not a subscription"
                            aria-label={`Mark ${c.vendor} as not a subscription`}
                            disabled={exclude.isPending}
                            onClick={(e) => {
                              // The row itself toggles its transactions
                              e.stopPropagation();
                              exclude.mutate(chargeTransactionIds(c));
                            }}
                          >
                            <EyeOff />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                    {open && (
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableCell colSpan={canEdit ? 9 : 8} className="whitespace-normal py-2 pl-6 max-sm:max-w-0 max-sm:px-1">
                          <div className="overflow-hidden rounded-md border border-border/40">
                            <TransactionTable transactions={transactions} amountClass="text-finance-red" />
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
