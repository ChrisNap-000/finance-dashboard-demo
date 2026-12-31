"use client";

import { usePendingPreference } from "@/components/providers/pending-provider";
import { cn } from "@/lib/utils";

export function PendingToggle() {
  const { includePending, setIncludePending } = usePendingPreference();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={includePending}
      onClick={() => setIncludePending(!includePending)}
      title="Include transactions that haven't posted yet in every report, balance, and loan total"
      className="inline-flex shrink-0 items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
    >
      <span
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors",
          includePending ? "bg-primary" : "bg-muted-foreground/30"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3 w-3 rounded-full bg-background shadow-sm transition-transform",
            includePending ? "translate-x-3.5" : "translate-x-0.5"
          )}
        />
      </span>
      <span className="max-sm:hidden">Include pending</span>
      <span className="sm:hidden">Pending</span>
    </button>
  );
}
