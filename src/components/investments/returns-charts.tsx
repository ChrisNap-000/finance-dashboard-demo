"use client";

import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Area,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import type { GrowthPoint, PeriodMonth } from "@/lib/investment-returns";
import { formatCompactCurrency, formatCurrency } from "@/lib/format";
import type { ChartColors } from "@/hooks/use-chart-colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatSignedCurrency, formatSignedPct } from "@/components/investments/returns-summary";

function TooltipBox({ colors, children }: { colors: ChartColors; children: React.ReactNode }) {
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
      {children}
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      style={{
        display: "inline-block",
        width: 8,
        height: 8,
        borderRadius: "50%",
        backgroundColor: color,
        marginRight: 6,
      }}
    />
  );
}

const axisProps = (colors: ChartColors) => ({
  tick: { fill: colors.text, fontSize: 12 },
  axisLine: false,
  tickLine: false,
});

// What you put in (opening balance + net deposits) next to what it's worth.
// The gap between the line and the filled area is market growth.
export function GrowthChart({
  points,
  colors,
  note,
}: {
  points: GrowthPoint[];
  colors: ChartColors;
  note?: string;
}) {
  const balanceColor = colors.categorical[0];
  const investedColor = colors.categorical[1];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your Money vs. Market Growth</CardTitle>
        <p className="text-xs text-muted-foreground">
          Filled area: opening balance plus everything you deposited, minus withdrawals. Line: what it&apos;s worth.
          The gap is what the market added.{note ? ` ${note}` : ""}
        </p>
      </CardHeader>
      <CardContent>
        {points.length < 2 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Not enough months to chart yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={288}>
            <ComposedChart data={points} margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" {...axisProps(colors)} />
              <YAxis
                width={64}
                {...axisProps(colors)}
                domain={["auto", "auto"]}
                tickFormatter={(v) => formatCompactCurrency(v)}
              />
              <Tooltip
                cursor={{ stroke: colors.grid }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as GrowthPoint;
                  return (
                    <TooltipBox colors={colors}>
                      <p style={{ fontWeight: 600, marginBottom: 4 }}>{label}</p>
                      <p style={{ margin: "2px 0" }}>
                        <Swatch color={balanceColor} />
                        Balance: {formatCurrency(p.balance)}
                      </p>
                      <p style={{ margin: "2px 0" }}>
                        <Swatch color={investedColor} />
                        Your money in: {formatCurrency(p.invested)}
                      </p>
                      <p style={{ margin: "4px 0 0", fontWeight: 600 }}>
                        Market growth: {formatSignedCurrency(p.growth)}
                      </p>
                    </TooltipBox>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ paddingTop: 8 }}
                iconSize={10}
                formatter={(value) => <span style={{ color: colors.text, fontSize: 12 }}>{value}</span>}
              />
              <Area
                type="stepAfter"
                dataKey="invested"
                name="Your money in"
                stroke={investedColor}
                strokeWidth={2}
                fill={investedColor}
                fillOpacity={0.15}
                baseValue="dataMin"
                activeDot={{ r: 4, strokeWidth: 2, stroke: colors.tooltipBg }}
              />
              <Line
                type="monotone"
                dataKey="balance"
                name="Balance"
                stroke={balanceColor}
                strokeWidth={2}
                dot={{ r: 4, fill: colors.tooltipBg, strokeWidth: 2 }}
                activeDot={{ r: 5, strokeWidth: 2, stroke: colors.tooltipBg }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

// Each month's return with deposits taken out, in % (time-weighted building
// block) or $.
export function MonthlyReturnChart({
  months,
  colors,
  showPct,
}: {
  months: PeriodMonth[];
  colors: ChartColors;
  showPct: boolean;
}) {
  const key = showPct ? "return_pct" : "investment_gain";
  const data = months.filter((m) => m[key] !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Monthly Return</CardTitle>
        <p className="text-xs text-muted-foreground">
          Growth each month after removing deposits and withdrawals. Green is a gain, red a loss.
        </p>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No months with tracked returns yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height={288}>
            <BarChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
              <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month_label" {...axisProps(colors)} />
              <YAxis
                width={64}
                {...axisProps(colors)}
                tickFormatter={(v) => (showPct ? `${Number(v).toFixed(1)}%` : formatCompactCurrency(v))}
              />
              <ReferenceLine y={0} stroke={colors.text} strokeOpacity={0.4} />
              <Tooltip
                cursor={{ fill: colors.grid, fillOpacity: 0.4 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const m = payload[0].payload as PeriodMonth;
                  return (
                    <TooltipBox colors={colors}>
                      <p style={{ fontWeight: 600, marginBottom: 4 }}>{m.month_label}</p>
                      <p style={{ margin: "2px 0" }}>Return: {formatSignedPct(m.return_pct)}</p>
                      <p style={{ margin: "2px 0" }}>Gain: {formatSignedCurrency(m.investment_gain)}</p>
                      <p style={{ margin: "2px 0" }}>Net deposits: {formatSignedCurrency(m.net_flow)}</p>
                      <p style={{ margin: "2px 0" }}>
                        Balance: {formatCurrency(m.start_balance)} → {formatCurrency(m.end_balance)}
                      </p>
                    </TooltipBox>
                  );
                }}
              />
              <Bar dataKey={key} name={showPct ? "Return %" : "Return $"} radius={[4, 4, 0, 0]} maxBarSize={48}>
                {data.map((m) => (
                  <Cell
                    key={m.period_month}
                    fill={(m[key] ?? 0) >= 0 ? colors.green : colors.red}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
