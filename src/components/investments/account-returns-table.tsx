"use client";

import { useMemo } from "react";
import { summarize, type InvestmentReturnRow } from "@/lib/investment-returns";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatSignedCurrency,
  formatSignedPct,
  gainClass,
} from "@/components/investments/returns-summary";

interface AccountReturnsTableProps {
  /** Rows already limited to the selected period and accounts */
  rows: InvestmentReturnRow[];
  accountNames: string[];
  periodLabel: string;
}

export function AccountReturnsTable({ rows, accountNames, periodLabel }: AccountReturnsTableProps) {
  const lines = useMemo(
    () =>
      accountNames
        .map((name) => {
          const accountRows = rows.filter((r) => r.account_name === name);
          return {
            name,
            hasData: accountRows.length > 0,
            tracked: accountRows.every((r) => r.flows_tracked),
            summary: summarize(accountRows),
          };
        })
        .filter((l) => l.hasData),
    [rows, accountNames]
  );
  const total = useMemo(() => summarize(rows), [rows]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By Account · {periodLabel}</CardTitle>
        <p className="text-xs text-muted-foreground">
          Return = balance change minus net contributions. Income (dividends and interest) is already inside the return.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {lines.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No complete months for the selected accounts yet.
          </p>
        ) : (
          <Table className="max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Contributions</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Withdrawals</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Income</TableHead>
                <TableHead className="text-right">Return $</TableHead>
                <TableHead className="text-right">Return %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map(({ name, tracked, summary: s }) => (
                <TableRow key={name}>
                  <TableCell className="font-medium max-sm:whitespace-normal max-sm:wrap-anywhere">
                    {name}
                    {!tracked && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        Contributions not entered
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">{formatCurrency(s.end_balance)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{tracked ? formatCurrency(s.contributions) : "—"}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{tracked ? formatCurrency(s.withdrawals) : "—"}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    {tracked ? formatCurrency(s.dividends + s.interest) : "—"}
                  </TableCell>
                  <TableCell className={cn("text-right", gainClass(s.investment_gain))}>
                    {formatSignedCurrency(s.investment_gain)}
                  </TableCell>
                  <TableCell className={cn("text-right", gainClass(s.twr_pct))}>
                    {formatSignedPct(s.twr_pct)}
                  </TableCell>
                </TableRow>
              ))}
              {lines.length > 1 && (
                <TableRow className="font-semibold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right">{formatCurrency(total.end_balance)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{formatCurrency(total.contributions)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{formatCurrency(total.withdrawals)}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{formatCurrency(total.dividends + total.interest)}</TableCell>
                  <TableCell className={cn("text-right", gainClass(total.investment_gain))}>
                    {formatSignedCurrency(total.investment_gain)}
                  </TableCell>
                  <TableCell className={cn("text-right", gainClass(total.twr_pct))}>
                    {formatSignedPct(total.twr_pct)}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
