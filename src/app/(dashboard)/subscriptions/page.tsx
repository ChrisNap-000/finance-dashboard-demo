"use client";

import { useDemo } from "@/components/providers/demo-provider";
import { useRecurringCharges } from "@/hooks/use-recurring-charges";
import { TILE_GRID } from "@/components/dashboard/kpi-cards";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate } from "@/lib/format";
import { RecurringChargesTable } from "@/components/subscriptions/recurring-charges-table";
import { NotSubscriptionsCard } from "@/components/subscriptions/not-subscriptions-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendingUp } from "lucide-react";

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card>
      <CardContent className="p-4 max-sm:py-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold max-sm:text-xl tabular-nums">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export default function SubscriptionsPage() {
  const { data, isLoading, error } = useRecurringCharges();
  const { isDemoMode } = useDemo();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          Couldn&apos;t load your recurring charges.
        </CardContent>
      </Card>
    );
  }

  const lapsedCount = data.charges.length - data.activeCount;

  return (
    <div className="space-y-6">
      <div className={cn(TILE_GRID, "sm:grid-cols-3")}>
        <SummaryCard
          label="Active"
          value={String(data.activeCount)}
          hint={lapsedCount > 0 ? `${lapsedCount} stopped` : "Recurring charges"}
        />
        <SummaryCard
          label="Per Month"
          value={formatCurrency(data.monthlyTotal)}
          hint="Yearly and quarterly charges spread by month"
        />
        <SummaryCard label="Per Year" value={formatCurrency(data.annualTotal)} hint="At current prices, or the average for bills that vary" />
      </div>

      {data.priceIncreases.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-finance-red" />
              Price Increases
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {data.priceIncreases.map((c) => {
                const p = c.priceChange!;
                const pct = ((p.to - p.from) / p.from) * 100;
                return (
                  <li key={c.id} className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{c.vendor}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatCurrency(p.from)} → {formatCurrency(p.to)}{" "}
                      <span className="text-finance-red">(+{pct.toFixed(1)}%)</span> since {formatDate(p.date)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <RecurringChargesTable charges={data.charges} canEdit={!isDemoMode} />

      {data.notSubscriptions.length > 0 && (
        <NotSubscriptionsCard items={data.notSubscriptions} canEdit={!isDemoMode} />
      )}
    </div>
  );
}
