"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { usePendingPreference } from "@/components/providers/pending-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchNetWorth } from "@/lib/queries/net-worth";
import { loadDemoNetWorth } from "@/lib/demo-net-worth";

export function useNetWorth() {
  const { isDemoMode, demoReady } = useDemo();
  const { includePending } = usePendingPreference();

  return useQuery({
    queryKey: ["netWorth", isDemoMode, includePending],
    queryFn: () =>
      isDemoMode ? loadDemoNetWorth() : fetchNetWorth(getSupabaseBrowserClient(), includePending),
    enabled: demoReady,
  });
}
