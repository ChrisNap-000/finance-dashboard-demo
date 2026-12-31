"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { formatCurrency } from "@/lib/format";
import type { ChartColors } from "@/hooks/use-chart-colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface AllocationSlice {
  label: string;
  value: number;
}

// Same ceiling as the spending donut: 7 named slices, the rest fold into a
// neutral "Other" so the categorical colors never cycle.
const MAX_SLICES = 7;

function foldIntoOther(data: AllocationSlice[]): AllocationSlice[] {
  const sorted = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= MAX_SLICES + 1) return sorted;
  const top = sorted.slice(0, MAX_SLICES);
  const other = sorted.slice(MAX_SLICES).reduce((t, d) => t + d.value, 0);
  return [...top, { label: "Other", value: other }];
}

function colorFor(label: string, index: number, c: ChartColors): string {
  return label === "Other" ? c.otherGray : c.categorical[index % c.categorical.length];
}

export function AllocationDonut({
  title,
  data,
  colors: c,
}: {
  title: string;
  data: AllocationSlice[];
  colors: ChartColors;
}) {
  const slices = foldIntoOther(data);
  const total = slices.reduce((t, s) => t + s.value, 0);
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {slices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No holdings for the selected accounts.</p>
        ) : (
          <div className="flex flex-col-reverse gap-4 lg:flex-row lg:items-center">
            <div className="grid shrink-0 grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 gap-y-2 text-xs text-muted-foreground lg:w-72">
              {slices.map((s, i) => (
                <div key={s.label} className="contents">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colorFor(s.label, i, c) }} />
                  <span className="truncate text-foreground">{s.label}</span>
                  <span className="text-right">{formatCurrency(s.value)}</span>
                  <span className="w-12 text-right">{pct(s.value).toFixed(1)}%</span>
                </div>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="value"
                    nameKey="label"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius="60%"
                    outerRadius="84%"
                    paddingAngle={2}
                    stroke={c.tooltipBg}
                    strokeWidth={2}
                  >
                    {slices.map((s, i) => (
                      <Cell key={s.label} fill={colorFor(s.label, i, c)} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      const s = payload?.[0]?.payload as AllocationSlice | undefined;
                      if (!active || !s) return null;
                      return (
                        <div
                          className="rounded-lg px-3 py-2 text-xs shadow-sm"
                          style={{ backgroundColor: c.tooltipBg, border: `1px solid ${c.tooltipBorder}`, color: c.text }}
                        >
                          <div className="font-semibold">{s.label}</div>
                          <div>
                            {formatCurrency(s.value)} ({pct(s.value).toFixed(1)}%)
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-muted-foreground">Total</span>
                <span className="text-xl font-bold text-foreground">{formatCurrency(total)}</span>
              </div>
            </div>
            <div aria-hidden className="hidden shrink-0 lg:block lg:w-72" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
