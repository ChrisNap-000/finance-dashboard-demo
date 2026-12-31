"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchBudgets,
  fetchBudgetCategoryOptions,
  upsertBudget,
  deleteBudget,
  type BudgetInput,
} from "@/lib/queries/budgets";
import {
  loadDemoBudgets,
  loadDemoBudgetCategoryOptions,
} from "@/lib/demo-budget-queries";

// Budgets don't depend on the pending toggle; only the spending they're
// compared against does (via usePnlBreakdown).
export function useBudgets() {
  const { isDemoMode, demoReady } = useDemo();

  return useQuery({
    queryKey: ["budgets", isDemoMode],
    queryFn: () =>
      isDemoMode ? loadDemoBudgets() : fetchBudgets(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

// Categories that can be budgeted: every expense category, after overrides.
export function useBudgetCategoryOptions() {
  const { isDemoMode, demoReady } = useDemo();

  return useQuery({
    queryKey: ["budgetCategoryOptions", isDemoMode],
    queryFn: () =>
      isDemoMode
        ? loadDemoBudgetCategoryOptions()
        : fetchBudgetCategoryOptions(getSupabaseBrowserClient()),
    enabled: demoReady,
  });
}

export function useUpsertBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: BudgetInput) =>
      upsertBudget(getSupabaseBrowserClient(), input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
  });
}

export function useDeleteBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (budgetId: number) =>
      deleteBudget(getSupabaseBrowserClient(), budgetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
    },
  });
}
