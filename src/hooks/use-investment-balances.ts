"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchInvestmentBalances } from "@/lib/queries/investment-balances";
import { loadDemoInvestmentBalances } from "@/lib/demo-data";

export function useInvestmentBalances() {
  const { isDemoMode } = useDemo();

  return useQuery({
    queryKey: ["investmentBalances", isDemoMode],
    queryFn: async () => {
      return isDemoMode
        ? await loadDemoInvestmentBalances()
        : await fetchInvestmentBalances(getSupabaseBrowserClient());
    },
  });
}
