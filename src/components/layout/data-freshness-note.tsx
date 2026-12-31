"use client";

import { usePathname } from "next/navigation";
import { AlertTriangle, Clock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDataFreshness } from "@/hooks/use-data-freshness";
import { recordsAddedLabel, summarizeFreshness, type FreshnessDetail } from "@/lib/data-freshness";
import { timeAgo } from "@/lib/connection-health";
import { cn } from "@/lib/utils";

function exactTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function DetailList({ title, items }: { title: string; items: FreshnessDetail[] }) {
  return (
    <div className="space-y-1">
      <p className="font-medium text-foreground">{title}</p>
      {items.map((d) => (
        <div key={d.label}>
          <div className="flex justify-between gap-4">
            <span>{d.label}</span>
            <span className="shrink-0 tabular-nums">{d.at ? exactTime(d.at) : "Never"}</span>
          </div>
          {d.recordsAdded !== null && <p className="text-right">{recordsAddedLabel(d.recordsAdded)}</p>}
          {d.error && <p className="text-finance-red">Last run failed: {d.error}</p>}
        </div>
      ))}
    </div>
  );
}

/**
 * "Synced 5 hours ago, 12 records added · Newest record added 2 days ago" above each tab's
 * content. Click it for the time per sync job and per data source. Hidden on
 * tabs without a mapping and until sql/06_sync_and_server.sql has run.
 */
export function DataFreshnessNote() {
  const pathname = usePathname();
  const { data } = useDataFreshness();
  if (!data) return null;
  const summary = summarizeFreshness(pathname, data);
  if (!summary) return null;

  const hasSyncs = summary.syncDetails.length > 0;
  const count = summary.lastSyncRecordsAdded;
  const synced = summary.lastSyncedAt
    ? `Synced ${timeAgo(summary.lastSyncedAt)}${count !== null ? `, ${recordsAddedLabel(count)}` : ""}`
    : "Not synced yet";
  const added = summary.lastAddedAt ? `Newest record added ${timeAgo(summary.lastAddedAt)}` : "No records yet";

  return (
    <div className="mb-4 flex justify-end">
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              className="flex items-center gap-1.5 rounded px-1 text-xs text-muted-foreground hover:text-foreground max-sm:flex-wrap max-sm:justify-end"
            >
              {summary.syncFailed ? (
                <AlertTriangle className="h-3.5 w-3.5 text-finance-red" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              {hasSyncs && (
                <>
                  <span className={cn(summary.syncFailed && "text-finance-red")}>
                    {synced}
                    {summary.syncFailed && " (last run failed)"}
                  </span>
                  <span aria-hidden>·</span>
                </>
              )}
              <span>{added}</span>
            </button>
          }
        />
        <PopoverContent align="end" className="w-80 space-y-3 text-xs text-muted-foreground">
          {hasSyncs && <DetailList title="Last successful sync" items={summary.syncDetails} />}
          <DetailList title="Newest record added or changed" items={summary.sourceDetails} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
