"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { usePendingPreference } from "@/components/providers/pending-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchActiveLoans,
  fetchLoanTransactions,
  updateTransactionLoanId,
} from "@/lib/queries/loans";
import {
  loadDemoActiveLoans,
  loadDemoLoanTransactions,
} from "@/lib/demo-loan-queries";

export function useActiveLoans(loanType?: string) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();

  return useQuery({
    queryKey: ["activeLoans", loanType, isDemoMode, includePending],
    queryFn: () =>
      isDemoMode
        ? loadDemoActiveLoans(loanType)
        : fetchActiveLoans(getSupabaseBrowserClient(), includePending, loanType),
    enabled: demoReady,
  });
}

export function useLoanTransactions(loanId: number | null) {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();

  return useQuery({
    queryKey: ["loanTransactions", loanId, isDemoMode, includePending],
    queryFn: () => {
      if (loanId === null) return Promise.resolve([]);
      return isDemoMode
        ? loadDemoLoanTransactions(loanId)
        : fetchLoanTransactions(getSupabaseBrowserClient(), loanId, includePending);
    },
    enabled: demoReady && loanId !== null,
  });
}

export function useUpdateLoanId() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      transactionId,
      loanId,
    }: {
      transactionId: number;
      loanId: number | null;
    }) =>
      updateTransactionLoanId(
        getSupabaseBrowserClient(),
        transactionId,
        loanId
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["filteredTransactions"] });
      queryClient.invalidateQueries({ queryKey: ["activeLoans"] });
      queryClient.invalidateQueries({ queryKey: ["loanTransactions"] });
    },
  });
}
