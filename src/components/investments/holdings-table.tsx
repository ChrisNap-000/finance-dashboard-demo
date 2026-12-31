"use client";

import { Fragment } from "react";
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
import { totalsOf, type HoldingLine } from "@/lib/investment-holdings";

export interface HoldingGroup {
  label: string;
  lines: HoldingLine[];
  /** An account that isn't itemized (Retirement): one value, no holdings */
  notItemized?: { value: number };
}

const COLUMNS = 9;

function GroupTotalRow({ label, lines, extra = 0 }: { label: string; lines: HoldingLine[]; extra?: number }) {
  const t = totalsOf(lines);
  return (
    <TableRow className="font-semibold">
      <TableCell colSpan={2} className="max-sm:hidden">{label}</TableCell>
      {/* Phones hide the second column, so a span would swallow the value */}
      <TableCell className="whitespace-normal sm:hidden">{label}</TableCell>
      <TableCell className="text-right">{formatCurrency(t.value + extra)}</TableCell>
      <TableCell className="hidden md:table-cell" />
      <TableCell className="hidden md:table-cell" />
      <TableCell className={cn("hidden text-right md:table-cell", gainClass(t.unrealized_gain))}>
        {formatSignedCurrency(t.unrealized_gain)}
      </TableCell>
      <TableCell className="hidden text-right sm:table-cell">{formatCurrency(t.income)}</TableCell>
      <TableCell className={cn("text-right max-sm:hidden", gainClass(t.gain))}>{formatSignedCurrency(t.gain)}</TableCell>
      <TableCell className={cn("text-right", gainClass(t.gain))}>
        <span className="sm:hidden">{formatSignedCurrency(t.gain)}</span>
      </TableCell>
    </TableRow>
  );
}

export function HoldingsTable({
  groups,
  periodLabel,
  showAccount,
}: {
  groups: HoldingGroup[];
  periodLabel: string;
  /** Show each holding's account (when grouped by type) */
  showAccount: boolean;
}) {
  const allLines = groups.flatMap((g) => g.lines);
  const notItemizedTotal = groups.reduce((t, g) => t + (g.notItemized?.value ?? 0), 0);
  const anyEstimated = allLines.some((l) => l.cost_basis_estimated);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Holdings · {periodLabel}</CardTitle>
        <p className="text-xs text-muted-foreground">
          Value, weight and cost basis are as of the latest snapshot. Income and return cover the selected period.
          Return = value change minus net buys, plus income paid out. Cash funds show value and income only.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Holding</TableHead>
              <TableHead className="hidden sm:table-cell">{showAccount ? "Account" : "Type"}</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead className="hidden text-right md:table-cell">Weight</TableHead>
              <TableHead className="hidden text-right md:table-cell">Cost basis</TableHead>
              <TableHead className="hidden text-right md:table-cell">Unrealized</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Income</TableHead>
              <TableHead className="text-right max-sm:hidden">Return $</TableHead>
              <TableHead className="text-right">
                Return<span className="max-sm:hidden"> %</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((g) => (
              <Fragment key={g.label}>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableCell colSpan={COLUMNS} className="py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {g.label}
                  </TableCell>
                </TableRow>
                {g.lines.map((l) => (
                  <TableRow key={l.key}>
                    <TableCell className="font-medium">
                      {l.ticker ?? "—"}
                      <span className="block max-w-56 truncate text-xs max-sm:max-w-32 font-normal text-muted-foreground">{l.name}</span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {showAccount ? l.account_name : l.category}
                    </TableCell>
                    <TableCell className="text-right">
                      {l.value === 0 ? <span className="text-muted-foreground">Sold</span> : formatCurrency(l.value)}
                    </TableCell>
                    <TableCell className="hidden text-right md:table-cell">{l.weight_pct.toFixed(1)}%</TableCell>
                    <TableCell className="hidden text-right md:table-cell">
                      {l.cost_basis === null ? "—" : formatCurrency(l.cost_basis)}
                      {l.cost_basis_estimated && <span className="text-muted-foreground">*</span>}
                    </TableCell>
                    <TableCell className={cn("hidden text-right md:table-cell", gainClass(l.unrealized_gain))}>
                      {l.is_cash_equivalent ? "—" : formatSignedCurrency(l.unrealized_gain)}
                    </TableCell>
                    <TableCell className="hidden text-right sm:table-cell">{formatCurrency(l.income)}</TableCell>
                    <TableCell className={cn("text-right max-sm:hidden", gainClass(l.gain))}>{formatSignedCurrency(l.gain)}</TableCell>
                    <TableCell className={cn("text-right", gainClass(l.return_pct))}>
                      {formatSignedPct(l.return_pct)}
                      {l.gain != null && (
                        <span className={cn("block text-xs sm:hidden", gainClass(l.gain))}>
                          {formatSignedCurrency(l.gain)}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {g.notItemized && (
                  <TableRow>
                    <TableCell className="font-medium max-sm:whitespace-normal">
                      Not itemized
                      <span className="block text-xs font-normal text-muted-foreground">
                        Not linked to Plaid; see the Investments page for its return
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="text-right">{formatCurrency(g.notItemized.value)}</TableCell>
                    <TableCell colSpan={COLUMNS - 3} />
                  </TableRow>
                )}
                {g.lines.length > 1 && <GroupTotalRow label={`${g.label} total`} lines={g.lines} />}
              </Fragment>
            ))}
            {groups.length > 1 && <GroupTotalRow label="Total" lines={allLines} extra={notItemizedTotal} />}
          </TableBody>
        </Table>
        {anyEstimated && (
          <p className="mt-3 text-xs text-muted-foreground">
            * Estimated: the brokerage didn&apos;t report cost basis, so this is the value when tracking began plus net
            buys since.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
