"use client";

import {
  ResponsiveContainer,
  BarChart as RechartsBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
} from "recharts";
import type { MonthlyCashflowRow } from "@/lib/queries/dashboard";
import { formatCurrency, formatCompactCurrency } from "@/lib/format";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useChartColors } from "@/hooks/use-chart-colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface MonthlyCashflowChartProps {
  data: MonthlyCashflowRow[];
}

export function MonthlyCashflowChart({ data }: MonthlyCashflowChartProps) {
  const c = useChartColors();
  const isPhone = useIsPhone();

  if (data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Monthly Cash Flow</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={288}>
          <RechartsBarChart
            data={data}
            margin={isPhone ? { top: 20, right: 4, bottom: 0, left: 0 } : { top: 20, right: 20, bottom: 20, left: 10 }}
          >
            <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="month_label"
              tick={{ fill: c.text, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={isPhone ? 48 : 80}
              tick={{ fill: c.text, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => (isPhone ? formatCompactCurrency(v) : formatCurrency(v))}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: c.tooltipBg,
                border: `1px solid ${c.tooltipBorder}`,
                borderRadius: "8px",
                fontSize: 12,
              }}
              labelStyle={{ color: c.text, fontWeight: 600 }}
              itemStyle={{ color: c.text }}
              formatter={(value: number) => [
                formatCurrency(value),
                "Net Cash Flow",
              ]}
              cursor={{ fill: c.text, opacity: 0.1 }}
            />
            <Bar dataKey="net" name="Net Cash Flow" radius={[4, 4, 0, 0]}>
              {data.map((entry, index) => (
                <Cell
                  key={index}
                  fill={entry.net >= 0 ? c.green : c.red}
                />
              ))}
              <LabelList
                dataKey="net"
                content={({ x, y, width, height, value }) => {
                  const v = Number(value);
                  const bx = Number(x);
                  const by = Number(y);
                  const bh = Number(height);
                  // Positive bars get the label above; negative bars below.
                  const top = Math.min(by, by + bh);
                  const bottom = Math.max(by, by + bh);
                  return (
                    <text
                      x={bx + Number(width) / 2}
                      y={v >= 0 ? top - 6 : bottom + 14}
                      textAnchor="middle"
                      fill={c.text}
                      fontSize={11}
                    >
                      {formatCompactCurrency(v)}
                    </text>
                  );
                }}
              />
            </Bar>
          </RechartsBarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
