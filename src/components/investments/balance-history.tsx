"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { InvestmentPerformanceRow, InvestmentChartRow, InvestmentYearlyRow } from "@/lib/queries/investments";
import { formatCurrency } from "@/lib/format";
import { useChartColors, type ChartColors } from "@/hooks/use-chart-colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function getAccountColors(c: ChartColors): Record<string, string> {
  return {
    Northfield: c.green,
    Lakeside: c.blue,
    Retirement: c.orange,
  };
}

interface BalanceHistoryProps {
  accounts: InvestmentPerformanceRow[];
  monthlyData: InvestmentChartRow[];
  yearlyData: InvestmentYearlyRow[];
  /** Accounts to draw on the line chart. Defaults to every account. */
  chartAccountNames?: string[];
}

interface ChartDataPoint {
  label: string;
  [key: string]: string | number | null;
}

function BalanceLineChart({
  data,
  accountNames,
  title,
  changeKey,
  chartColors,
  accountColorMap,
}: {
  data: ChartDataPoint[];
  accountNames: string[];
  title: string;
  changeKey: string;
  chartColors: ChartColors;
  accountColorMap: Record<string, string>;
}) {
  if (data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={288}>
          <RechartsLineChart
            data={data}
            margin={{ top: 5, right: 20, bottom: 5, left: 10 }}
          >
            <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="label"
              tick={{ fill: chartColors.text, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={80}
              tick={{ fill: chartColors.text, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatCurrency(v)}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || payload.length === 0) return null;
                return (
                  <div
                    style={{
                      backgroundColor: chartColors.tooltipBg,
                      border: `1px solid ${chartColors.tooltipBorder}`,
                      borderRadius: "8px",
                      padding: "8px 12px",
                      fontSize: 12,
                    }}
                  >
                    <p style={{ color: chartColors.text, fontWeight: 600, marginBottom: 4 }}>
                      {label}
                    </p>
                    {payload.map((entry) => {
                      const pctKey = `${entry.dataKey}_${changeKey}`;
                      const pctVal = (entry.payload as ChartDataPoint)[pctKey] as number | null;
                      const pctStr =
                        pctVal !== null && pctVal !== undefined
                          ? ` (${pctVal >= 0 ? "+" : ""}${pctVal.toFixed(2)}%)`
                          : "";
                      return (
                        <p key={entry.dataKey as string} style={{ color: chartColors.text, margin: "2px 0" }}>
                          <span
                            style={{
                              display: "inline-block",
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              backgroundColor: accountColorMap[entry.dataKey as string] ?? chartColors.text,
                              marginRight: 6,
                            }}
                          />
                          {entry.dataKey as string}: {formatCurrency(entry.value as number)}
                          {pctStr}
                        </p>
                      );
                    })}
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{ paddingTop: 8 }}
              iconSize={10}
              formatter={(value) => (
                <span style={{ color: chartColors.text, fontSize: 12 }}>{value}</span>
              )}
            />
            {accountNames.map((name) => (
              <Line
                key={name}
                type="monotone"
                dataKey={name}
                stroke={accountColorMap[name] ?? chartColors.text}
                strokeWidth={2.5}
                dot={{ r: 3, fill: chartColors.tooltipBg, strokeWidth: 2 }}
                activeDot={{ r: 5, strokeWidth: 2 }}
              />
            ))}
          </RechartsLineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

export function BalanceHistory({
  accounts,
  monthlyData,
  yearlyData,
  chartAccountNames,
}: BalanceHistoryProps) {
  const [chartView, setChartView] = useState<"mom" | "yoy">("mom");
  const chartColors = useChartColors();
  const accountColorMap = getAccountColors(chartColors);

  const accountNames = accounts.map((a) => a.account_name);
  // Only the lines drawn feed the Y axis range, so limiting this list rescales the chart.
  const visibleAccountNames = chartAccountNames
    ? accountNames.filter((name) => chartAccountNames.includes(name))
    : accountNames;

  const momChartData = useMemo(() => {
    const allLabels = [...new Set(monthlyData.map((r) => r.month_label))];
    const sorted = allLabels.sort((a, b) => {
      const da = new Date(a + " 1");
      const db = new Date(b + " 1");
      return da.getTime() - db.getTime();
    });
    return sorted.map((label) => {
      const entry: ChartDataPoint = { label };
      for (const name of accountNames) {
        const row = monthlyData.find(
          (r) => r.month_label === label && r.account_name === name
        );
        entry[name] = row?.balance ?? null;
        entry[`${name}_mom_pct`] = row?.mom_pct ?? null;
      }
      return entry;
    });
  }, [monthlyData, accountNames]);

  const yoyChartData = useMemo(() => {
    const allYears = [...new Set(yearlyData.map((r) => r.year_label))].sort();
    return allYears.map((year) => {
      const entry: ChartDataPoint = { label: String(year) };
      for (const name of accountNames) {
        const row = yearlyData.find(
          (r) => r.year_label === year && r.account_name === name
        );
        entry[name] = row?.balance ?? null;
        entry[`${name}_yoy_pct`] = row?.yoy_pct ?? null;
      }
      return entry;
    });
  }, [yearlyData, accountNames]);

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <div className="inline-flex rounded-lg border border-border">
          <Button
            variant={chartView === "mom" ? "default" : "ghost"}
            size="sm"
            className="rounded-r-none"
            onClick={() => setChartView("mom")}
          >
            Monthly
          </Button>
          <Button
            variant={chartView === "yoy" ? "default" : "ghost"}
            size="sm"
            className="rounded-l-none"
            onClick={() => setChartView("yoy")}
          >
            Yearly
          </Button>
        </div>
      </div>

      {chartView === "mom" ? (
        <BalanceLineChart
          data={momChartData}
          accountNames={visibleAccountNames}
          title="Investment Balances (Monthly)"
          changeKey="mom_pct"
          chartColors={chartColors}
          accountColorMap={accountColorMap}
        />
      ) : (
        <BalanceLineChart
          data={yoyChartData}
          accountNames={visibleAccountNames}
          title="Investment Balances (Yearly)"
          changeKey="yoy_pct"
          chartColors={chartColors}
          accountColorMap={accountColorMap}
        />
      )}
    </div>
  );
}
