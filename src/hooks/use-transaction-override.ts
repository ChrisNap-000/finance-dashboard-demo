"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  upsertTransactionOverride,
  type OverrideData,
} from "@/lib/queries/upsert-override";
import type { AvailableFilters } from "@/lib/queries/dashboard";

export function useTransactionOverride() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: OverrideData) =>
      upsertTransactionOverride(getSupabaseBrowserClient(), data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["filteredTransactions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardKpis"] });
      queryClient.invalidateQueries({ queryKey: ["monthlyCashflow"] });
      queryClient.invalidateQueries({ queryKey: ["pnlBreakdown"] });
      queryClient.invalidateQueries({ queryKey: ["recurringCharges"] });

      // Optimistically add a newly typed category/note to the dropdown
      // options so it's selectable right away, before the refetch lands.
      for (const key of ["category", "notes"] as const) {
        const value = variables[key]?.trim();
        if (!value) continue;
        const listKey = key === "category" ? "categories" : "notes";
        queryClient.setQueriesData<AvailableFilters | undefined>(
          { queryKey: ["availableFilters"] },
          (old) =>
            old && !old[listKey].includes(value)
              ? { ...old, [listKey]: [...old[listKey], value].sort() }
              : old
        );
      }
      queryClient.invalidateQueries({ queryKey: ["availableFilters"] });
      queryClient.invalidateQueries({ queryKey: ["budgetCategoryOptions"] });
    },
  });
}
