"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { useConnections } from "@/hooks/use-connections";
import { connectionHealth, connectionsNeedingAttention } from "@/lib/connection-health";

/**
 * One-line header warning when a Plaid connection needs a reconnect, is
 * failing, or has stopped syncing. Hidden on the Connections page itself and
 * in demo mode (useConnections doesn't load there).
 */
export function ConnectionAlert() {
  const pathname = usePathname();
  const { data: connections } = useConnections();

  if (pathname === "/connections" || !connections) return null;
  const problems = connectionsNeedingAttention(connections);
  if (problems.length === 0) return null;

  const reauth = problems.filter((c) => connectionHealth(c) === "reauth");
  const names = (reauth.length > 0 ? reauth : problems).map((c) => c.institution_name).join(", ");
  const message =
    reauth.length > 0 ? `${names} needs you to log in again; data isn't updating.` : `${names} isn't syncing.`;

  return (
    <Link
      href="/connections"
      className="flex items-center gap-3 rounded-lg border border-finance-red/30 bg-finance-red/10 px-4 py-2 text-sm text-finance-red hover:bg-finance-red/15 max-sm:gap-2 max-sm:px-2 max-sm:text-xs"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="truncate">{message}</span>
      <span className="ml-auto shrink-0 font-medium underline underline-offset-2">
        {reauth.length > 0 ? "Reconnect" : "View connections"}
      </span>
    </Link>
  );
}
