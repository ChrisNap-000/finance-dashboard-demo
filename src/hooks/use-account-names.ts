"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAccountNames } from "@/lib/queries/account-names";
import { loadDemoAccountNames } from "@/lib/demo-data";

export function useAccountNames() {
  const { isDemoMode } = useDemo();

  return useQuery({
    queryKey: ["accountNames", isDemoMode],
    queryFn: async () => {
      return isDemoMode
        ? await loadDemoAccountNames()
        : await fetchAccountNames(getSupabaseBrowserClient());
    },
  });
}
