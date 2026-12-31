"use client";

import { Scale } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useNetWorth } from "@/hooks/use-net-worth";
import { useChartColors } from "@/hooks/use-chart-colors";
import { KpiCard } from "@/components/dashboard/kpi-cards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompactCurrency, formatCurrency, formatDate } from "@/lib/format";
import type { NetWorthCategory, NetWorthPoint } from "@/lib/net-worth";
import { cn } from "@/lib/utils";

type SeriesKey = "net_worth" | "cash" | "investments" | "debt";

const SERIES: { key: SeriesKey; label: string }[] = [
  { key: "net_worth", label: "Net worth" },
  { key: "cash", label: "Cash" },
  { key: "investments", label: "Investments" },
  { key: "debt", label: "Debt" },
];

const CATEGORY_LABELS: Record<NetWorthCategory, string> = {
  cash: "Cash",
  investments: "Investments",
  debt: "Debt",
};

function changeText(current: number, previous: number | undefined): { text: string; tone: string } | null {
  if (previous === undefined) return null;
  const diff = current - previous;
  const pct = previous !== 0 ? (diff / Math.abs(previous)) * 100 : null;
  return {
    text: `${diff >= 0 ? "+" : ""}${formatCurrency(diff)}${pct !== null ? ` (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)` : ""}`,
    tone: diff >= 0 ? "text-finance-green-light" : "text-finance-red",
  };
}

function NetWorthSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-card" />
        ))}
      </div>
      <div className="h-96 animate-pulse rounded-lg bg-card" />
    </div>
  );
}

export default function NetWorthPage() {
  const colors = useChartColors();
  const { data, isLoading, error } = useNetWorth();

  if (isLoading) return <NetWorthSkeleton />;

  if (error) {
    return (
      <Card className="mx-auto max-w-md">
        <CardContent className="p-6 text-sm text-destructive">
          Couldn&apos;t load net worth: {(error as Error).message}
        </CardContent>
      </Card>
    );
  }

  const points = data?.points ?? [];
  if (points.length === 0) {
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-finance-blue/20">
            <Scale className="h-6 w-6 text-finance-blue" />
          </div>
          <CardTitle>No balances yet</CardTitle>
        </CardHeader>
        <CardContent className="text-center text-sm text-muted-foreground">
          Net worth starts from your account balances. Add one on the Add Balance page.
        </CardContent>
      </Card>
    );
  }

  const latest = points[points.length - 1];
  const previous = points.length > 1 ? points[points.length - 2] : undefined;
  const hasDebt = points.some((p) => p.debt !== 0);
  const series = SERIES.filter((s) => s.key !== "debt" || hasDebt);
  // Fixed slot per entity (never re-assigned when Debt is hidden).
  const seriesColor: Record<SeriesKey, string> = {
    net_worth: colors.categorical[0],
    cash: colors.categorical[1],
    investments: colors.categorical[2],
    debt: colors.categorical[4],
  };
  const netChange = changeText(latest.net_worth, previous?.net_worth);

  const notes: string[] = [];
  if (data?.brokerage_cash_from) {
    notes.push(
      data.brokerage_cash_from === points[0].label
        ? "Cash includes cash held in investment accounts (the Holdings page's Cash type, e.g. money-market sweep funds)."
        : `Cash includes cash held in investment accounts (the Holdings page's Cash type) from ${data.brokerage_cash_from}, when holdings tracking began. Earlier months count it under Investments.`
    );
  }
  if (latest.investments_as_of && latest.investments_as_of < latest.as_of) {
    notes.push(
      `Investments use the latest monthly snapshot (${formatDate(latest.investments_as_of)}), so the current month's value updates on the 1st.`
    );
  }
  if (latest.lines.some((l) => l.category === "debt")) {
    notes.push(
      "Debt includes what's owed on credit cards (starting balance plus card activity) and loans (original amount minus the payments tagged to them, as on the Loans page)."
    );
  }
  if (data?.has_mortgage) {
    notes.push("The mortgage counts as debt, but the home's value isn't tracked, so net worth leaves out home equity.");
  }
  if (latest.missing.length > 0) {
    notes.push(`No balance yet for ${latest.missing.join(", ")}; left out of the totals.`);
  }

  // Newest first for the table.
  const rows = [...points].reverse();

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 max-sm:gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 max-sm:py-0">
            <p className="text-xs text-muted-foreground">Net worth · {formatDate(latest.as_of)}</p>
            <p className="mt-1 text-2xl font-bold text-finance-green-light max-sm:text-xl">{formatCurrency(latest.net_worth)}</p>
            {netChange && (
              <p className={cn("mt-1 text-xs", netChange.tone)}>
                {netChange.text} <span className="text-muted-foreground">vs {previous?.label}</span>
              </p>
            )}
          </CardContent>
        </Card>
        <KpiCard label="Cash" value={formatCurrency(latest.cash)} />
        <KpiCard label="Investments" value={formatCurrency(latest.investments)} />
        <KpiCard
          label="Debt"
          value={formatCurrency(latest.debt)}
          className={latest.debt > 0 ? "text-finance-red" : undefined}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Net worth by month</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={points} margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: colors.text, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={70}
                tick={{ fill: colors.text, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => formatCompactCurrency(v)}
              />
              <Tooltip
                cursor={{ stroke: colors.grid, strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload as NetWorthPoint;
                  return (
                    <div
                      style={{
                        backgroundColor: colors.tooltipBg,
                        border: `1px solid ${colors.tooltipBorder}`,
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: 12,
                        color: colors.text,
                      }}
                    >
                      <p style={{ fontWeight: 600, marginBottom: 4 }}>As of {formatDate(p.as_of)}</p>
                      {series.map((s) => (
                        <p key={s.key} style={{ margin: "2px 0" }}>
                          <span
                            style={{
                              display: "inline-block",
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              backgroundColor: seriesColor[s.key],
                              marginRight: 6,
                            }}
                          />
                          {s.label}: {formatCurrency(p[s.key])}
                        </p>
                      ))}
                      {p.investments_as_of && (
                        <p style={{ marginTop: 4, opacity: 0.7 }}>
                          Investments from the {formatDate(p.investments_as_of)} snapshot
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ paddingTop: 8 }}
                iconSize={10}
                formatter={(value) => <span style={{ color: colors.text, fontSize: 12 }}>{value}</span>}
              />
              {series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={seriesColor[s.key]}
                  strokeWidth={s.key === "net_worth" ? 3 : 2}
                  dot={{ r: 4, fill: colors.tooltipBg, strokeWidth: 2 }}
                  activeDot={{ r: 5, strokeWidth: 2 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Breakdown · {formatDate(latest.as_of)}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                {(["cash", "investments", "debt"] as NetWorthCategory[]).map((category) => {
                  const lines = latest.lines.filter((l) => l.category === category);
                  if (lines.length === 0) return null;
                  return [
                    <TableRow key={category} className="hover:bg-transparent">
                      <TableCell className="pt-4 text-xs font-semibold uppercase text-muted-foreground">
                        {CATEGORY_LABELS[category]}
                      </TableCell>
                      <TableCell className="pt-4 text-right text-xs font-semibold text-muted-foreground">
                        {formatCurrency(latest[category])}
                      </TableCell>
                    </TableRow>,
                    ...lines.map((l) => (
                      <TableRow key={`${category}-${l.name}`}>
                        <TableCell className="pl-4">{l.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {category === "debt" ? `-${formatCurrency(l.value)}` : formatCurrency(l.value)}
                        </TableCell>
                      </TableRow>
                    )),
                  ];
                })}
                <TableRow className="font-semibold">
                  <TableCell>Net worth</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(latest.net_worth)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">By month</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right max-sm:hidden">Cash</TableHead>
                    <TableHead className="text-right max-sm:hidden">Investments</TableHead>
                    {hasDebt && <TableHead className="text-right max-sm:hidden">Debt</TableHead>}
                    <TableHead className="text-right">Net worth</TableHead>
                    <TableHead className="text-right max-sm:hidden">Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((p, i) => {
                    const change = changeText(p.net_worth, rows[i + 1]?.net_worth);
                    return (
                      <TableRow key={p.as_of}>
                        <TableCell>
                          {p.label}
                          {p.as_of === latest.as_of && (
                            <span className="ml-1 text-xs text-muted-foreground">(to date)</span>
                          )}
                          <span className="block text-xs whitespace-normal text-muted-foreground sm:hidden">
                            <span className="whitespace-nowrap">Cash {formatCompactCurrency(p.cash)} ·</span>{" "}
                            <span className="whitespace-nowrap">
                              Invested {formatCompactCurrency(p.investments)}
                              {hasDebt && " ·"}
                            </span>{" "}
                            {hasDebt && (
                              <span className="whitespace-nowrap">Debt {formatCompactCurrency(p.debt)}</span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums max-sm:hidden">{formatCurrency(p.cash)}</TableCell>
                        <TableCell className="text-right tabular-nums max-sm:hidden">{formatCurrency(p.investments)}</TableCell>
                        {hasDebt && (
                          <TableCell className="text-right tabular-nums max-sm:hidden">{formatCurrency(p.debt)}</TableCell>
                        )}
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatCurrency(p.net_worth)}
                          <span className={cn("block text-xs font-normal sm:hidden", change?.tone)}>{change?.text}</span>
                        </TableCell>
                        <TableCell className={cn("text-right text-xs tabular-nums max-sm:hidden", change?.tone)}>
                          {change?.text ?? "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      {notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
