"use client";

import type { KpiData, AccountBalances } from "@/lib/queries/dashboard";
import { BALANCE_ACCOUNTS, BANK_ACCOUNTS } from "@/config/constants";
import { formatCurrency } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KpiCardsProps {
  kpis: KpiData;
  accountBalances: AccountBalances;
}

// Summary tiles: two across on phones, with an odd last tile filling its row.
export const TILE_GRID =
  "grid grid-cols-2 gap-4 max-sm:gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2";

export function KpiCard({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 max-sm:py-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-2xl font-bold max-sm:text-xl", className)}>{value}</p>
      </CardContent>
    </Card>
  );
}

export function KpiCards({ kpis, accountBalances }: KpiCardsProps) {
  const totalBalance = BALANCE_ACCOUNTS.reduce(
    (sum, acc) => sum + (accountBalances[acc] ?? 0),
    0
  );

  return (
    <div className="space-y-4 max-sm:space-y-3">
      <div className="flex justify-center">
        <div className="w-full max-w-sm">
          <KpiCard
            label="Total Balance"
            value={formatCurrency(totalBalance)}
            className="text-finance-green-light"
          />
        </div>
      </div>

      <div className={cn(TILE_GRID, "sm:grid-cols-3")}>
        <KpiCard
          label="Income"
          value={formatCurrency(kpis.income)}
          className="text-finance-green-light"
        />
        <KpiCard
          label="Spending"
          value={formatCurrency(Math.abs(kpis.spending))}
          className="text-finance-red"
        />
        <KpiCard
          label="Net Cash Flow"
          value={formatCurrency(kpis.net_cash_flow)}
          className={
            kpis.net_cash_flow >= 0
              ? "text-finance-green-light"
              : "text-finance-red"
          }
        />
      </div>

      <div className={cn(TILE_GRID, "sm:grid-cols-3")}>
        {BANK_ACCOUNTS.map((account) => (
          <KpiCard
            key={account}
            label={account}
            value={formatCurrency(accountBalances[account] ?? 0)}
          />
        ))}
      </div>
    </div>
  );
}
