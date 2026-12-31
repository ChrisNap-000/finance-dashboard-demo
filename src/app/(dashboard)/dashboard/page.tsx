"use client";

import { useState } from "react";
import {
  useAvailableFilters,
  useAccountBalances,
  useDashboardKpis,
  useMonthlyCashflow,
  usePnlBreakdown,
} from "@/hooks/use-dashboard-data";
import { useLatestPeriod } from "@/hooks/use-latest-period";
import type { DashboardFilters } from "@/lib/queries/dashboard";
import type { MultiMonthPeriod } from "@/types/filters";
import { SidebarFilters } from "@/components/dashboard/sidebar-filters";
import { MultiMonthPeriodFilters } from "@/components/dashboard/period-filters";
import { MultiSelect } from "@/components/ui/multi-select";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { MonthlyCashflowChart } from "@/components/dashboard/monthly-cashflow-chart";
import { PnlBreakdown } from "@/components/dashboard/pnl-breakdown";
import { PnlDownload } from "@/components/dashboard/pnl-download";
import { Skeleton } from "@/components/ui/skeleton";

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <Skeleton className="h-24 w-full max-w-sm" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}

export default function DashboardPage() {
  const { data: available, isLoading: filtersLoading } = useAvailableFilters();
  const { data: accountBalances, isLoading: balLoading } = useAccountBalances();
  const { latest, isLoading: latestLoading } = useLatestPeriod();

  // Until the user picks one, the period is every month of the latest year
  // with data, and the types are all of them.
  const [picked, setPicked] = useState<MultiMonthPeriod | null>(null);
  const [types, setTypes] = useState<string[] | null>(null);
  const period =
    picked ??
    (latest && { year: latest.year, months: [...(available?.months ?? [])], days: null });
  const transactionTypes = types ?? available?.types ?? [];

  const filters: DashboardFilters = {
    years: period ? [period.year] : [],
    months: period?.months ?? [],
    days: period?.days ?? [],
    transactionTypes,
  };

  const { data: kpis } = useDashboardKpis(filters);
  const { data: cashflow } = useMonthlyCashflow(filters);
  const { data: pnlRows } = usePnlBreakdown(filters);

  if (filtersLoading || balLoading || latestLoading) {
    return <DashboardSkeleton />;
  }

  const resetFilters = () => {
    setPicked(null);
    setTypes(null);
  };

  return (
    <div className="space-y-6">
      <SidebarFilters
        onReset={resetFilters}
        fields={
          <>
            {period && (
              <MultiMonthPeriodFilters
                period={period}
                yearOptions={available?.years ?? []}
                monthOptions={available?.months ?? []}
                onChange={setPicked}
              />
            )}
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">
                Transaction Type
              </label>
              <MultiSelect
                label="Types"
                options={available?.types ?? []}
                selected={transactionTypes}
                onChange={setTypes}
              />
            </div>
          </>
        }
      />

      <KpiCards
        kpis={kpis ?? { income: 0, spending: 0, net_cash_flow: 0 }}
        accountBalances={accountBalances ?? {}}
      />

      <MonthlyCashflowChart data={cashflow ?? []} />

      <PnlBreakdown rows={pnlRows ?? []} />

      <PnlDownload rows={pnlRows ?? []} />
    </div>
  );
}
