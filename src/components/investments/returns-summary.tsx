"use client";

import type { ReturnSummary } from "@/lib/investment-returns";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TILE_GRID } from "@/components/dashboard/kpi-cards";
import { Card, CardContent } from "@/components/ui/card";

export function formatSignedCurrency(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : ""}${formatCurrency(value)}`;
}

export function formatSignedPct(value: number | null | undefined, digits = 2): string {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function gainClass(value: number | null | undefined): string {
  if (value == null) return "text-muted-foreground";
  return value >= 0 ? "text-finance-green-light" : "text-finance-red";
}

export function formatShortDate(date: string | null): string {
  if (!date) return "";
  return new Date(date + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Tile({
  label,
  value,
  detail,
  valueClassName,
}: {
  label: string;
  value: string;
  detail?: string;
  valueClassName?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 max-sm:py-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-xl font-bold", valueClassName)}>{value}</p>
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  );
}

export function ReturnsSummary({ summary }: { summary: ReturnSummary }) {
  const range =
    summary.from && summary.to
      ? `${formatShortDate(summary.from)} – ${formatShortDate(summary.to)}`
      : "No complete months yet";

  return (
    <div className="space-y-2">
      <div className={cn(TILE_GRID, "lg:grid-cols-4")}>
        <Tile
          label="Total Balance"
          value={formatCurrency(summary.end_balance)}
          detail={summary.to ? `As of ${formatShortDate(summary.to)}` : undefined}
          valueClassName="text-foreground"
        />
        <Tile
          label="Net Contributions"
          value={formatSignedCurrency(summary.net_flow)}
          detail={`In ${formatCurrency(summary.contributions)} · Out ${formatCurrency(summary.withdrawals)}`}
          valueClassName="text-foreground"
        />
        <Tile
          label="Investment Return"
          value={formatSignedCurrency(summary.investment_gain)}
          detail={`Dividends ${formatCurrency(summary.dividends)} · Interest ${formatCurrency(summary.interest)} · Fees ${formatCurrency(summary.fees)}`}
          valueClassName={gainClass(summary.investment_gain)}
        />
        <Tile
          label="Rate of Return (time-weighted)"
          value={formatSignedPct(summary.twr_pct)}
          detail={range}
          valueClassName={gainClass(summary.twr_pct)}
        />
      </div>
      {summary.untracked_accounts.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {summary.untracked_accounts.join(", ")} {summary.untracked_accounts.length === 1 ? "is" : "are"} counted
          in the balance but left out of the return figures until {summary.untracked_accounts.length === 1 ? "its" : "their"}{" "}
          contributions are entered (Recurring contributions, below). Otherwise every deposit would look like growth.
        </p>
      )}
    </div>
  );
}
