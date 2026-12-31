"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Layers } from "lucide-react";
import {
  useInvestmentPerformance,
  useInvestmentHoldings,
  useInvestmentHoldingFlows,
} from "@/hooks/use-investment-data";
import { useChartColors } from "@/hooks/use-chart-colors";
import { SidebarFilters } from "@/components/dashboard/sidebar-filters";
import { MultiSelect } from "@/components/ui/multi-select";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AllocationDonut, type AllocationSlice } from "@/components/investments/allocation-donut";
import { HoldingsTable, type HoldingGroup } from "@/components/investments/holdings-table";
import { formatShortDate } from "@/components/investments/returns-summary";
import { RETURN_PERIOD_LABELS, type ReturnPeriod } from "@/lib/investment-returns";
import { HOLDING_CATEGORY_ORDER, buildHoldingsView, type HoldingCategory } from "@/lib/investment-holdings";

type Grouping = "account" | "type";

const PERIOD_OPTIONS = (Object.keys(RETURN_PERIOD_LABELS) as ReturnPeriod[]).map((value) => ({
  value,
  label: RETURN_PERIOD_LABELS[value],
}));

function HoldingsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-80 animate-pulse rounded-lg bg-card" />
      <div className="h-96 animate-pulse rounded-lg bg-card" />
    </div>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-center py-20">
      <Card className="max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-finance-blue/20">
            <Layers className="h-6 w-6 text-finance-blue" />
          </div>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-center text-sm text-muted-foreground">{children}</CardContent>
      </Card>
    </div>
  );
}

export default function HoldingsPage() {
  const chartColors = useChartColors();
  const { data: performance, isLoading: perfLoading } = useInvestmentPerformance();
  const { data: snapshots, error: holdingsError, isLoading: holdingsLoading } = useInvestmentHoldings();
  const { data: flows, error: flowsError } = useInvestmentHoldingFlows();

  // null = every account selected (the default)
  const [chartAccounts, setChartAccounts] = useState<string[] | null>(null);
  const [period, setPeriod] = useState<ReturnPeriod>("ytd");
  const [grouping, setGrouping] = useState<Grouping>("account");
  // null = every type selected (the default)
  const [chartTypes, setChartTypes] = useState<HoldingCategory[] | null>(null);

  const accountNames = useMemo(() => (performance ?? []).map((a) => a.account_name), [performance]);
  const selectedAccounts = chartAccounts ?? accountNames;

  const view = useMemo(
    () =>
      buildHoldingsView(
        (snapshots ?? []).filter((s) => selectedAccounts.includes(s.account_name)),
        flows ?? [],
        period
      ),
    [snapshots, flows, period, selectedAccounts]
  );

  // Selected accounts with no holdings data (Retirement): one value each.
  const itemizedAccounts = new Set((snapshots ?? []).map((s) => s.account_name));
  const notItemizedAccounts = (performance ?? []).filter(
    (a) => selectedAccounts.includes(a.account_name) && !itemizedAccounts.has(a.account_name)
  );

  // Type filter: the types the selected accounts hold, plus "Not itemized"
  // when an un-itemized account (Retirement) is selected.
  const typeOptions = HOLDING_CATEGORY_ORDER.filter((c) =>
    c === "Not itemized" ? notItemizedAccounts.length > 0 : view.lines.some((l) => l.category === c)
  );
  const selectedTypes = chartTypes ?? typeOptions;
  const lines = view.lines.filter((l) => selectedTypes.includes(l.category));
  const notItemized = selectedTypes.includes("Not itemized") ? notItemizedAccounts : [];

  const groups: HoldingGroup[] =
    grouping === "account"
      ? [
          ...[...new Set(lines.map((l) => l.account_name))].map((name) => ({
            label: name,
            lines: lines.filter((l) => l.account_name === name),
          })),
          ...notItemized.map((a) => ({
            label: a.account_name,
            lines: [],
            notItemized: { value: a.current_balance },
          })),
        ]
      : [
          ...HOLDING_CATEGORY_ORDER.map((category) => ({
            label: category,
            lines: lines
              .filter((l) => l.category === category)
              .sort((a, b) => b.value - a.value),
          })).filter((g) => g.lines.length > 0),
          ...(notItemized.length > 0
            ? [
                {
                  label: `Not itemized (${notItemized.map((a) => a.account_name).join(", ")})`,
                  lines: [],
                  notItemized: { value: notItemized.reduce((t, a) => t + a.current_balance, 0) },
                },
              ]
            : []),
        ];

  const multipleAccounts = new Set(lines.map((l) => l.account_name)).size > 1;
  const slices: AllocationSlice[] =
    grouping === "account"
      ? [
          ...lines
            .filter((l) => l.value > 0)
            .map((l) => ({
              label: `${l.ticker ?? l.name} · ${l.category}${multipleAccounts ? ` (${l.account_name})` : ""}`,
              value: l.value,
            })),
          ...notItemized.map((a) => ({ label: `${a.account_name} (not itemized)`, value: a.current_balance })),
        ]
      : groups.map((g) => ({
          label: g.notItemized ? "Not itemized" : g.label,
          value: g.lines.reduce((t, l) => t + l.value, 0) + (g.notItemized?.value ?? 0),
        }));

  const resetFilters = () => {
    setChartAccounts(null);
    setChartTypes(null);
  };

  if (perfLoading || holdingsLoading) return <HoldingsSkeleton />;

  const loadError = holdingsError ?? flowsError;
  if (loadError) {
    return (
      <Notice title="Holdings aren't available yet">
        <p>
          The database tables for holdings haven&apos;t been installed. Run{" "}
          <code>sql/03_investments.sql</code> in the Supabase SQL editor.
        </p>
        <p className="text-xs">{(loadError as Error).message}</p>
      </Notice>
    );
  }

  if (!snapshots || snapshots.length === 0) {
    return (
      <Notice title="No holdings yet">
        <p>
          Holdings are saved with the monthly investment balance sync on the 1st of each month. Tracking starts with
          the next run, or run the Sync Investment Balances workflow now to take the first snapshot.
        </p>
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <SidebarFilters
        onReset={resetFilters}
        fields={
          <>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Account</label>
              <MultiSelect
                label="Accounts"
                options={accountNames}
                selected={selectedAccounts}
                onChange={setChartAccounts}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Type</label>
              <MultiSelect
                label="Types"
                options={typeOptions}
                selected={selectedTypes}
                onChange={(types) => setChartTypes(types as HoldingCategory[])}
              />
            </div>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          As of {formatShortDate(view.as_of)} · tracking since {formatShortDate(view.first_snapshot)}
          {!view.has_periods && " · returns appear after the second monthly snapshot"}
        </p>
        <div className="flex flex-wrap gap-2">
          <SegmentedToggle options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
          <SegmentedToggle
            options={[
              { value: "account", label: "By account" },
              { value: "type", label: "By type" },
            ]}
            value={grouping}
            onChange={setGrouping}
          />
        </div>
      </div>

      <AllocationDonut
        title={grouping === "account" ? "Allocation by Holding" : "Allocation by Type"}
        data={slices}
        colors={chartColors}
      />

      <HoldingsTable
        groups={groups}
        periodLabel={RETURN_PERIOD_LABELS[period]}
        showAccount={grouping === "type"}
      />
    </div>
  );
}
