"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchDataFreshness } from "@/lib/queries/data-freshness";
import { demoFreshness } from "@/lib/data-freshness";

/** When each sync last ran and when each data source last changed. Shared by every tab. */
export function useDataFreshness() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: ["dataFreshness", isDemoMode],
    queryFn: () => (isDemoMode ? demoFreshness() : fetchDataFreshness(getSupabaseBrowserClient())),
    enabled: demoReady,
    // A missing table or function (migration not run yet) won't fix itself on retry.
    retry: false,
  });
}
