"use client";

import { useMemo, useState } from "react";
import type { FlowClass, InvestmentActivityRow } from "@/lib/investment-returns";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDeleteManualInvestmentFlow } from "@/hooks/use-investment-data";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Trash2 } from "lucide-react";

const CLASS_LABEL: Record<FlowClass, string> = {
  contribution: "Deposit",
  withdrawal: "Withdrawal",
  dividend: "Dividend",
  interest: "Interest",
  fee: "Fee",
  buy: "Buy",
  sell: "Sell",
  sweep: "Cash sweep",
  other: "Other",
};

const SOURCE_LABEL: Record<InvestmentActivityRow["source"], string> = {
  plaid: "Plaid",
  manual: "Manual",
  schedule: "Scheduled",
};

// Trades and sweeps move money around inside an account; hidden by default.
const INTERNAL: FlowClass[] = ["buy", "sell", "sweep", "other"];

interface InvestmentActivityProps {
  /** Already limited to the selected accounts and Year/Month filters */
  activity: InvestmentActivityRow[];
  canEdit: boolean;
}

export function InvestmentActivity({ activity, canEdit }: InvestmentActivityProps) {
  const [showInternal, setShowInternal] = useState(false);
  const deleteMutation = useDeleteManualInvestmentFlow();

  const rows = useMemo(
    () =>
      activity
        .filter((a) => showInternal || !INTERNAL.includes(a.flow_class))
        .sort((a, b) => b.activity_date.localeCompare(a.activity_date) || b.activity_id.localeCompare(a.activity_id)),
    [activity, showInternal]
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Activity</CardTitle>
          <p className="text-xs text-muted-foreground">
            Deposits and withdrawals change what you&apos;ve put in. Dividends, interest and fees are part of the return.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowInternal((v) => !v)}>
          {showInternal ? "Hide trades" : "Show trades"}
        </Button>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No activity for the selected accounts and dates. Plaid activity appears after the daily investment sync runs.
          </p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            <Table className="max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="hidden sm:table-cell">Description</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  {canEdit && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((a) => {
                  const manualId =
                    a.source === "manual" && a.activity_id.startsWith("txn-")
                      ? Number(a.activity_id.slice(4))
                      : null;
                  return (
                    <TableRow key={a.activity_id}>
                      <TableCell className="whitespace-nowrap">{formatDate(a.activity_date)}</TableCell>
                      <TableCell className="max-sm:whitespace-normal max-sm:wrap-anywhere">{a.account_name}</TableCell>
                      <TableCell>
                        <span className="flex flex-wrap items-center gap-1">
                          {CLASS_LABEL[a.flow_class]}
                          {a.source !== "plaid" && (
                            <Badge variant="outline" className="text-[10px]">
                              {SOURCE_LABEL[a.source]}
                            </Badge>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">
                        {a.description}
                        {a.ticker ? ` · ${a.ticker}` : ""}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right whitespace-nowrap",
                          a.is_external_flow ? "font-medium" : "text-muted-foreground"
                        )}
                      >
                        {a.amount >= 0 ? "+" : ""}
                        {formatCurrency(a.amount)}
                      </TableCell>
                      {canEdit && (
                        <TableCell>
                          {manualId !== null && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0"
                              aria-label="Delete manual entry"
                              disabled={deleteMutation.isPending}
                              onClick={() => {
                                if (window.confirm("Delete this manual entry?")) deleteMutation.mutate(manualId);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {deleteMutation.error && (
          <p className="mt-2 text-sm text-destructive">{(deleteMutation.error as Error).message}</p>
        )}
      </CardContent>
    </Card>
  );
}
