"use client";

import type { ReactNode } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useChartColors, type ChartColors } from "@/hooks/use-chart-colors";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface CategorySpend {
  category: string;
  amount: number;
}

interface SpendingDonutChartProps {
  data: CategorySpend[];
  // Total income for the same period/category filter as `data`; the
  // denominator for "Share of income" mode.
  income: number;
  // Controlled by the page so the expenses list can follow the same basis.
  basis: Basis;
  onBasisChange: (b: Basis) => void;
  // Present only for the current month; when `enabled`, `income` is already
  // last month's income and this just drives the toggle and labels.
  priorIncome?: PriorIncomeOption;
}

export interface PriorIncomeOption {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  monthName: string;
  // Last month's actual income, shown as the estimate box's placeholder.
  monthIncome: number;
  // Raw text of the written-in estimate; the page decides whether it's usable.
  estimate: string;
  onEstimateChange: (value: string) => void;
}

// Digits with an optional decimal point and up to two decimal places.
const ESTIMATE_PATTERN = /^\d*\.?\d{0,2}$/;

export type Basis = "spending" | "income";

// Token ceiling: 7 named slices max, the rest fold into a neutral "Other".
const MAX_SLICES = 7;

// Spending beyond income wraps onto an outer ring. One extra ring shows up to
// 2x income; anything past that is noted in text rather than drawn.
const MAX_RINGS = 2;

const EPSILON = 0.005;

function foldIntoOther(data: CategorySpend[]): CategorySpend[] {
  const sorted = [...data].filter((d) => d.amount > 0).sort((a, b) => b.amount - a.amount);
  if (sorted.length <= MAX_SLICES + 1) return sorted;
  const top = sorted.slice(0, MAX_SLICES);
  const otherTotal = sorted.slice(MAX_SLICES).reduce((sum, d) => sum + d.amount, 0);
  return [...top, { category: "Other", amount: otherTotal }];
}

function colorFor(category: string, index: number, c: ChartColors): string {
  return category === "Other" ? c.otherGray : c.categorical[index % c.categorical.length];
}

interface RingSlice {
  key: string;
  // Arc size on this ring — may be only part of a category that wraps.
  value: number;
  // The category's full amount, for tooltips.
  amount: number;
  label: string;
  kind: "expense" | "leftover" | "filler";
  fill: string;
}

// Lays expense slices end to end along a track whose full circle equals
// `denominator`. The first lap is the main ring; spill-over goes onto the
// outer ring. Unused space on the main ring is "Left over"; on the outer ring
// it's an invisible filler so the overflow arc is proportional.
function buildRings(slices: CategorySpend[], denominator: number, c: ChartColors): RingSlice[][] {
  const rings: RingSlice[][] = [[]];
  let cursor = 0;
  slices.forEach((s, i) => {
    let remaining = s.amount;
    while (remaining > EPSILON) {
      const lap = Math.floor(cursor / denominator + 1e-9);
      if (lap >= MAX_RINGS) return;
      rings[lap] ??= [];
      const take = Math.min(denominator * (lap + 1) - cursor, remaining);
      rings[lap].push({
        key: `${s.category}-${lap}`,
        value: take,
        amount: s.amount,
        label: s.category,
        kind: "expense",
        fill: colorFor(s.category, i, c),
      });
      cursor += take;
      remaining -= take;
    }
  });

  const mainGap = denominator - Math.min(cursor, denominator);
  if (mainGap > EPSILON) {
    rings[0].push({
      key: "leftover",
      value: mainGap,
      amount: mainGap,
      label: "Left over",
      kind: "leftover",
      fill: "transparent",
    });
  }
  if (rings[1]) {
    const outerGap = denominator * 2 - Math.min(cursor, denominator * 2);
    if (outerGap > EPSILON) {
      rings[1].push({
        key: "filler",
        value: outerGap,
        amount: 0,
        label: "",
        kind: "filler",
        fill: "transparent",
      });
    }
  }
  return rings;
}

function BasisToggle({ value, onChange }: { value: Basis; onChange: (b: Basis) => void }) {
  const options: { value: Basis; label: string }[] = [
    { value: "income", label: "Share of Income" },
    { value: "spending", label: "Share of Spending" },
  ];
  return (
    <div className="inline-flex rounded-md border border-border p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded px-2.5 py-1 transition-colors",
            value === o.value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function PriorIncomeToggle({ option }: { option: PriorIncomeOption }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={option.enabled}
      onClick={() => option.onChange(!option.enabled)}
      className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
    >
      <span
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors",
          option.enabled ? "bg-primary" : "bg-muted-foreground/30"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-3 w-3 rounded-full bg-background shadow-sm transition-transform",
            option.enabled ? "translate-x-3.5" : "translate-x-0.5"
          )}
        />
      </span>
      Use {option.monthName} income
    </button>
  );
}

// One row of the vertical legend; its four cells sit in the parent grid so
// amounts and percentages line up in columns.
function LegendRow({
  swatch,
  label,
  amount,
  percent,
}: {
  swatch: ReactNode;
  label: string;
  amount: number;
  percent: number;
}) {
  return (
    <>
      <span className="flex items-center">{swatch}</span>
      <span className="truncate" title={label}>
        {label}
      </span>
      <span className="text-right tabular-nums">{formatCurrency(amount)}</span>
      <span className="text-right tabular-nums">{percent.toFixed(1)}%</span>
    </>
  );
}

function IncomeEstimateInput({ option }: { option: PriorIncomeOption }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-muted-foreground">
        $
      </span>
      <Input
        type="text"
        inputMode="decimal"
        aria-label="Estimated income for this month"
        placeholder={option.monthIncome.toFixed(2)}
        value={option.estimate}
        onChange={(e) => {
          const v = e.target.value.replace(/,/g, "");
          if (ESTIMATE_PATTERN.test(v)) option.onEstimateChange(v);
        }}
        className="h-7 w-28 pl-5 text-xs md:text-xs"
      />
    </div>
  );
}

export function SpendingDonutChart({
  data,
  income,
  basis,
  onBasisChange,
  priorIncome,
}: SpendingDonutChartProps) {
  const c = useChartColors();
  const usingPrior = basis === "income" && !!priorIncome?.enabled;

  const slices = foldIntoOther(data);
  const spending = slices.reduce((sum, s) => sum + s.amount, 0);
  const denominator = basis === "spending" ? spending : income;
  const pctOf = (v: number) => (denominator > 0 ? (v / denominator) * 100 : 0);

  const rings = denominator > 0 ? buildRings(slices, denominator, c) : [];
  const leftover = income - spending;
  const overflowing = basis === "income" && leftover < -EPSILON;

  let emptyMessage: string | null = null;
  if (basis === "spending" && slices.length === 0) {
    emptyMessage = "No expense transactions for this month.";
  } else if (basis === "income" && income <= 0) {
    emptyMessage = `No income recorded for ${usingPrior ? priorIncome!.monthName : "this month"}, so there's nothing to compare spending against.`;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col items-start gap-2">
            <CardTitle className="text-base">Spending by Category</CardTitle>
            {basis === "income" && priorIncome && (
              <div className="flex items-center gap-3">
                <PriorIncomeToggle option={priorIncome} />
                {/* Always laid out, just hidden while the switch is off, so
                    flipping it doesn't shift anything. */}
                <div className={cn(!usingPrior && "invisible")} aria-hidden={!usingPrior}>
                  <IncomeEstimateInput option={priorIncome} />
                </div>
              </div>
            )}
          </div>
          <BasisToggle value={basis} onChange={onBasisChange} />
        </div>
      </CardHeader>
      <CardContent>
        {emptyMessage ? (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <>
            {/* Legend on the left of the chart from lg up; on narrower screens
                it drops below the chart so the donut keeps its full width. */}
            <div className="flex flex-col-reverse gap-4 lg:flex-row lg:items-center">
              <div className="grid shrink-0 grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 gap-y-2 text-xs text-muted-foreground lg:w-72">
                {slices.map((s, i) => (
                  <LegendRow
                    key={s.category}
                    swatch={
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: colorFor(s.category, i, c) }}
                      />
                    }
                    label={s.category}
                    amount={s.amount}
                    percent={pctOf(s.amount)}
                  />
                ))}
                {basis === "income" && !overflowing && leftover > EPSILON && (
                  <LegendRow
                    swatch={
                      <span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted-foreground" />
                    }
                    label="Left over"
                    amount={leftover}
                    percent={pctOf(leftover)}
                  />
                )}
              </div>
              <div className="relative min-w-0 flex-1">
                <ResponsiveContainer width="100%" height={320}>
                  <PieChart>
                    {rings.map((ring, r) => (
                      <Pie
                        key={r}
                        data={ring}
                        dataKey="value"
                        nameKey="label"
                        // Clockwise from 12 o'clock, so the outer ring's overflow
                        // arc visibly continues where the main ring ends.
                        startAngle={90}
                        endAngle={-270}
                        innerRadius={r === 0 ? "60%" : "86%"}
                        outerRadius={r === 0 ? "82%" : "94%"}
                        paddingAngle={2}
                        stroke={c.tooltipBg}
                        strokeWidth={2}
                      >
                        {ring.map((s) => (
                          <Cell
                            key={s.key}
                            fill={s.fill}
                            {...(s.kind === "leftover" && {
                              stroke: c.text,
                              strokeOpacity: 0.45,
                              strokeWidth: 1.5,
                              strokeDasharray: "4 3",
                            })}
                            {...(s.kind === "filler" && { stroke: "none", pointerEvents: "none" })}
                          />
                        ))}
                      </Pie>
                    ))}
                    <Tooltip
                      content={({ active, payload }) => {
                        const s = payload?.[0]?.payload as RingSlice | undefined;
                        if (!active || !s || s.kind === "filler") return null;
                        return (
                          <div
                            className="rounded-lg px-3 py-2 text-xs shadow-sm"
                            style={{
                              backgroundColor: c.tooltipBg,
                              border: `1px solid ${c.tooltipBorder}`,
                              color: c.text,
                            }}
                          >
                            <div className="font-semibold">{s.label}</div>
                            <div>
                              {formatCurrency(s.amount)} ({pctOf(s.amount).toFixed(1)}% of {basis})
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  {basis === "spending" ? (
                    <>
                      <span className="text-xs text-muted-foreground">Total Spending</span>
                      <span className="text-xl font-bold text-finance-red">
                        {formatCurrency(spending)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-muted-foreground">
                        {overflowing ? "Over income by" : "Left over"}
                      </span>
                      <span
                        className={cn(
                          "text-xl font-bold",
                          overflowing ? "text-finance-red" : "text-finance-green"
                        )}
                      >
                        {formatCurrency(Math.abs(leftover))}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {pctOf(spending).toFixed(1)}% of income spent
                      </span>
                    </>
                  )}
                </div>
              </div>
              {/* Mirrors the legend's width so the donut sits at the card's
                  center rather than the center of the leftover space. */}
              <div aria-hidden className="hidden shrink-0 lg:block lg:w-72" />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
