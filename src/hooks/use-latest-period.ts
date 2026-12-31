"use client";

import { useMemo } from "react";
import { useAvailableFilters, useMonthlyCashflow } from "@/hooks/use-dashboard-data";
import type { DashboardFilters, MonthlyCashflowRow } from "@/lib/queries/dashboard";

export interface YearMonth {
  year: number;
  month: number;
}

// "Current month" means the most recent month with actual data, not the
// calendar month — Plaid sync lag or a fresh month with no postings yet
// would otherwise land the default view on an empty page.
function latestPeriod(
  cashflow: MonthlyCashflowRow[],
  fallbackYears: number[]
): YearMonth | null {
  if (cashflow.length === 0) {
    return fallbackYears.length > 0 ? { year: fallbackYears[0], month: 1 } : null;
  }
  const latestKey = cashflow.reduce(
    (max, r) => (r.sort_key > max ? r.sort_key : max),
    cashflow[0].sort_key
  );
  const [y, m] = latestKey.split("-").map(Number);
  return { year: y, month: m };
}

// null until loaded, and stays null when there's no data at all.
export function useLatestPeriod(): { latest: YearMonth | null; isLoading: boolean } {
  const { data: available, isLoading: filtersLoading } = useAvailableFilters();

  // Unfiltered-months query (all known years) purely to find the latest
  // month that actually has data.
  const allYearsFilters: DashboardFilters = useMemo(
    () => ({ years: available?.years ?? [], months: [], days: [], transactionTypes: [] }),
    [available]
  );
  const { data: cashflow, isLoading: cashflowLoading } = useMonthlyCashflow(allYearsFilters);

  const latest = useMemo(
    () => (available && cashflow ? latestPeriod(cashflow, available.years) : null),
    [available, cashflow]
  );

  return { latest, isLoading: filtersLoading || cashflowLoading };
}
