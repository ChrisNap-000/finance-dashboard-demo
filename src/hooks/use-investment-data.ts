"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchInvestmentPerformance,
  fetchInvestmentChartMonthly,
  fetchInvestmentChartYearly,
  fetchInvestmentReturnsMonthly,
  fetchInvestmentActivity,
  fetchContributionSchedules,
  upsertContributionSchedule,
  deleteContributionSchedule,
  insertManualInvestmentFlow,
  deleteManualInvestmentFlow,
  fetchInvestmentHoldings,
  fetchInvestmentHoldingFlows,
  type ContributionScheduleInput,
  type ManualInvestmentFlowInput,
} from "@/lib/queries/investments";
import {
  loadDemoInvestmentPerformance,
  loadDemoInvestmentChartMonthly,
  loadDemoInvestmentChartYearly,
  loadDemoInvestmentReturnsMonthly,
  loadDemoInvestmentActivity,
  loadDemoContributionSchedules,
  loadDemoInvestmentHoldings,
  loadDemoInvestmentHoldingFlows,
} from "@/lib/demo-investment-queries";

export function useInvestmentPerformance() {
  const { isDemoMode } = useDemo();
  return useQuery({
    queryKey: ["investmentPerformance", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentPerformance()
        : fetchInvestmentPerformance(getSupabaseBrowserClient()),
  });
}

export function useInvestmentChartMonthly(
  years: number[] | null,
  months: number[] | null
) {
  const { isDemoMode } = useDemo();
  return useQuery({
    queryKey: ["investmentChartMonthly", years, months, isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentChartMonthly(years, months)
        : fetchInvestmentChartMonthly(
            getSupabaseBrowserClient(),
            years,
            months
          ),
  });
}

export function useInvestmentChartYearly() {
  const { isDemoMode } = useDemo();
  return useQuery({
    queryKey: ["investmentChartYearly", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentChartYearly()
        : fetchInvestmentChartYearly(getSupabaseBrowserClient()),
  });
}

// ---------- investment returns ----------

export function useInvestmentReturnsMonthly() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["investmentReturnsMonthly", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentReturnsMonthly()
        : fetchInvestmentReturnsMonthly(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

export function useInvestmentActivity() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["investmentActivity", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentActivity()
        : fetchInvestmentActivity(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

export function useContributionSchedules() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["contributionSchedules", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoContributionSchedules()
        : fetchContributionSchedules(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

// ---------- holdings (per security) ----------

export function useInvestmentHoldings() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["investmentHoldings", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentHoldings()
        : fetchInvestmentHoldings(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

export function useInvestmentHoldingFlows() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["investmentHoldingFlows", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoInvestmentHoldingFlows()
        : fetchInvestmentHoldingFlows(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

// Anything that changes flows changes the returns and the activity list.
function useInvalidateInvestmentFlows() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["contributionSchedules"] });
    queryClient.invalidateQueries({ queryKey: ["investmentActivity"] });
    queryClient.invalidateQueries({ queryKey: ["investmentReturnsMonthly"] });
  };
}

export function useUpsertContributionSchedule() {
  const invalidate = useInvalidateInvestmentFlows();
  return useMutation({
    mutationFn: (input: ContributionScheduleInput) =>
      upsertContributionSchedule(getSupabaseBrowserClient(), input),
    onSuccess: invalidate,
  });
}

export function useDeleteContributionSchedule() {
  const invalidate = useInvalidateInvestmentFlows();
  return useMutation({
    mutationFn: (scheduleId: number) =>
      deleteContributionSchedule(getSupabaseBrowserClient(), scheduleId),
    onSuccess: invalidate,
  });
}

export function useInsertManualInvestmentFlow() {
  const invalidate = useInvalidateInvestmentFlows();
  return useMutation({
    mutationFn: (input: ManualInvestmentFlowInput) =>
      insertManualInvestmentFlow(getSupabaseBrowserClient(), input),
    onSuccess: invalidate,
  });
}

export function useDeleteManualInvestmentFlow() {
  const invalidate = useInvalidateInvestmentFlows();
  return useMutation({
    mutationFn: (investmentTransactionId: number) =>
      deleteManualInvestmentFlow(getSupabaseBrowserClient(), investmentTransactionId),
    onSuccess: invalidate,
  });
}
