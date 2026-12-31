"use client";

import { useQuery } from "@tanstack/react-query";
import { useDemo } from "@/components/providers/demo-provider";
import type { PlaidConnection } from "@/lib/connection-health";

export const CONNECTIONS_QUERY_KEY = ["plaidConnections"] as const;

async function fetchConnections(): Promise<PlaidConnection[]> {
  const res = await fetch("/api/plaid/connections");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to load connections");
  // Status columns are missing if plaid_connections predates them (sql/01_core_tables.sql).
  return (data.connections ?? []).map((c: Partial<PlaidConnection>) => ({
    ...c,
    last_synced_at: c.last_synced_at ?? null,
    last_error_code: c.last_error_code ?? null,
    last_error_message: c.last_error_message ?? null,
    last_error_at: c.last_error_at ?? null,
  }));
}

/** The user's Plaid connections. Not loaded in demo mode (there are none). */
export function useConnections() {
  const { isDemoMode, demoReady } = useDemo();
  return useQuery({
    queryKey: CONNECTIONS_QUERY_KEY,
    queryFn: fetchConnections,
    enabled: demoReady && !isDemoMode,
    staleTime: 5 * 60 * 1000,
  });
}
