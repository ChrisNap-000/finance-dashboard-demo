"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { setTransactionPnlOverride } from "@/lib/queries/pnl-override";

export function useSetPnlOverride() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      transactionId,
      pnlOverride,
    }: {
      transactionId: number;
      pnlOverride: boolean | null;
    }) =>
      setTransactionPnlOverride(
        getSupabaseBrowserClient(),
        transactionId,
        pnlOverride
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["filteredTransactions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardKpis"] });
      queryClient.invalidateQueries({ queryKey: ["monthlyCashflow"] });
      queryClient.invalidateQueries({ queryKey: ["pnlBreakdown"] });
      queryClient.invalidateQueries({ queryKey: ["recurringCharges"] });
    },
  });
}
