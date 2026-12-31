"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { usePendingPreference } from "@/components/providers/pending-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchRecurringInputs } from "@/lib/queries/recurring-charges";
import {
  addSubscriptionExclusions,
  fetchSubscriptionExclusions,
  removeSubscriptionExclusions,
} from "@/lib/queries/subscription-exclusions";
import { localToday } from "@/lib/queries/fetch-all";
import { loadDemoRecurringInputs, loadDemoSubscriptionExclusions } from "@/lib/demo-recurring-charges";
import { applyExclusions, detectRecurringCharges } from "@/lib/recurring-charges";

/**
 * Subscriptions and other recurring charges found in the transaction history,
 * with the ones marked "not a subscription" split out.
 */
export function useRecurringCharges() {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();

  const inputs = useQuery({
    queryKey: ["recurringCharges", isDemoMode],
    queryFn: async () =>
      isDemoMode
        ? loadDemoRecurringInputs()
        : { rows: await fetchRecurringInputs(getSupabaseBrowserClient()), asOf: localToday() },
    enabled: demoReady,
  });

  // Its own query, so flagging a charge doesn't reload every transaction.
  const exclusions = useQuery({
    queryKey: ["subscriptionExclusions", isDemoMode],
    queryFn: () =>
      isDemoMode ? loadDemoSubscriptionExclusions() : fetchSubscriptionExclusions(getSupabaseBrowserClient()),
    enabled: demoReady,
  });

  const data = useMemo(() => {
    if (!inputs.data || !exclusions.data) return undefined;
    const { rows, asOf } = inputs.data;
    const visible = includePending ? rows : rows.filter((r) => !r.is_pending);
    // All rows here, so Restore also clears a flag on a pending row the toggle hides.
    return applyExclusions(detectRecurringCharges(visible, asOf).charges, rows, exclusions.data);
  }, [inputs.data, exclusions.data, includePending]);

  return {
    data,
    isLoading: inputs.isLoading || exclusions.isLoading,
    error: inputs.error ?? exclusions.error,
  };
}

/** Marks a recurring charge "not a subscription", by flagging its transactions. */
export function useExcludeSubscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (transactionIds: number[]) =>
      addSubscriptionExclusions(getSupabaseBrowserClient(), transactionIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["subscriptionExclusions"] }),
  });
}

/** Removes "not a subscription" flags, which puts the charge back on the list. */
export function useRestoreSubscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (transactionIds: number[]) =>
      removeSubscriptionExclusions(getSupabaseBrowserClient(), transactionIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["subscriptionExclusions"] }),
  });
}
