"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAccountBalances } from "@/lib/queries/account-balances";
import { loadDemoAccountBalances } from "@/lib/demo-data";

export function useAccountBalances() {
  const { isDemoMode } = useDemo();

  return useQuery({
    queryKey: ["accountBalances", isDemoMode],
    queryFn: async () => {
      return isDemoMode
        ? await loadDemoAccountBalances()
        : await fetchAccountBalances(getSupabaseBrowserClient());
    },
  });
}
