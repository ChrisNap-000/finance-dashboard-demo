"use client";

import type { KpiData } from "@/lib/queries/dashboard";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { KpiCard, TILE_GRID } from "@/components/dashboard/kpi-cards";

interface MonthlyKpiCardsProps {
  kpis: KpiData;
}

export function MonthlyKpiCards({ kpis }: MonthlyKpiCardsProps) {
  return (
    <div className={cn(TILE_GRID, "sm:grid-cols-3")}>
      <KpiCard
        label="Total Income"
        value={formatCurrency(kpis.income)}
        className="text-finance-green-light"
      />
      <KpiCard
        label="Total Expenses"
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
  );
}
