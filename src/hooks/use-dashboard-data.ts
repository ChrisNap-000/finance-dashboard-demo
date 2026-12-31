"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { usePendingPreference } from "@/components/providers/pending-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchDashboardKpis,
  fetchMonthlyCashflow,
  fetchPnlBreakdown,
  fetchFilteredTransactions,
  fetchAvailableFilters,
  fetchAccountBalances,
  type DashboardFilters,
} from "@/lib/queries/dashboard";
import {
  loadDemoKpis,
  loadDemoMonthlyCashflow,
  loadDemoPnlBreakdown,
  loadDemoFilteredTransactions,
  loadDemoAvailableFilters,
  loadDemoAccountBalances,
} from "@/lib/demo-queries";

export function useAvailableFilters() {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["availableFilters", isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoAvailableFilters()
        : fetchAvailableFilters(getSupabaseBrowserClient(), includePending),
    enabled: demoReady,
  });
}

export function useAccountBalances() {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["accountBalances", isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoAccountBalances()
        : fetchAccountBalances(getSupabaseBrowserClient(), includePending),
    enabled: demoReady,
  });
}

export function useDashboardKpis(filters: DashboardFilters) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["dashboardKpis", filters, isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoKpis(filters)
        : fetchDashboardKpis(getSupabaseBrowserClient(), filters, includePending),
    enabled: demoReady && filters.years.length > 0,
  });
}

export function useMonthlyCashflow(filters: DashboardFilters) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["monthlyCashflow", filters, isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoMonthlyCashflow(filters)
        : fetchMonthlyCashflow(getSupabaseBrowserClient(), filters, includePending),
    enabled: demoReady && filters.years.length > 0,
  });
}

export function usePnlBreakdown(filters: DashboardFilters) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["pnlBreakdown", filters, isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoPnlBreakdown(filters)
        : fetchPnlBreakdown(getSupabaseBrowserClient(), filters, includePending),
    enabled: demoReady && filters.years.length > 0,
  });
}

export function useFilteredTransactions(filters: DashboardFilters) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();
  return useQuery({
    queryKey: ["filteredTransactions", filters, isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoFilteredTransactions(filters)
        : fetchFilteredTransactions(getSupabaseBrowserClient(), filters, includePending),
    enabled: demoReady && filters.years.length > 0,
  });
}
