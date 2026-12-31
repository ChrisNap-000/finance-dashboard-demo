"use client";

import { useMemo, useState } from "react";
import {
  useInvestmentPerformance,
  useInvestmentChartMonthly,
  useInvestmentChartYearly,
  useInvestmentReturnsMonthly,
  useInvestmentActivity,
  useContributionSchedules,
} from "@/hooks/use-investment-data";
import { useAvailableFilters } from "@/hooks/use-dashboard-data";
import { useChartColors } from "@/hooks/use-chart-colors";
import { useDemo } from "@/components/providers/demo-provider";
import { BalanceHistory } from "@/components/investments/balance-history";
import { ReturnsSummary } from "@/components/investments/returns-summary";
import { AccountReturnsTable } from "@/components/investments/account-returns-table";
import { GrowthChart, MonthlyReturnChart } from "@/components/investments/returns-charts";
import { InvestmentActivity } from "@/components/investments/investment-activity";
import {
  ContributionScheduleCard,
  type InvestmentAccount,
} from "@/components/investments/contribution-schedule-card";
import { SidebarFilters } from "@/components/dashboard/sidebar-filters";
import { MultiSelect, MultiSelectNumbers } from "@/components/ui/multi-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { TrendingUp } from "lucide-react";
import { MANUAL_CONTRIBUTION_ACCOUNTS, MONTH_NAMES } from "@/config/constants";
import {
  RETURN_PERIOD_LABELS,
  combineByMonth,
  growthSeries,
  rowsForPeriod,
  summarize,
  type ReturnPeriod,
} from "@/lib/investment-returns";
import type { FilterState } from "@/types/filters";

function InvestmentsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-card" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-lg bg-card" />
      <div className="h-80 animate-pulse rounded-lg bg-card" />
    </div>
  );
}

const PERIOD_OPTIONS = (Object.keys(RETURN_PERIOD_LABELS) as ReturnPeriod[]).map((value) => ({
  value,
  label: RETURN_PERIOD_LABELS[value],
}));

export default function InvestmentsPage() {
  const { isDemoMode } = useDemo();
  const chartColors = useChartColors();
  const { data: performance, isLoading: perfLoading } = useInvestmentPerformance();
  const { data: available } = useAvailableFilters();
  const { data: returnRows, error: returnsError, isLoading: returnsLoading } = useInvestmentReturnsMonthly();
  const { data: activity } = useInvestmentActivity();
  const { data: schedules } = useContributionSchedules();

  const [filters, setFilters] = useState<FilterState>({
    years: [],
    months: [],
    transactionTypes: [],
  });
  // null = every account selected (the default)
  const [chartAccounts, setChartAccounts] = useState<string[] | null>(null);
  const [period, setPeriod] = useState<ReturnPeriod>("ytd");
  const [showPct, setShowPct] = useState(true);

  const filterYears = filters.years.length > 0 ? filters.years : null;
  const filterMonths =
    filters.months.length > 0
      ? filters.months.map((name) => (MONTH_NAMES as readonly string[]).indexOf(name) + 1)
      : null;

  const { data: monthlyData } = useInvestmentChartMonthly(filterYears, filterMonths);
  const { data: yearlyData } = useInvestmentChartYearly();

  const availableMonthNames = (available?.months ?? []).map((m) => MONTH_NAMES[m - 1]);

  const resetFilters = () => {
    setFilters({
      years: available?.years?.length ? [available.years[0]] : [],
      months: [...availableMonthNames],
      transactionTypes: [],
    });
    setChartAccounts(null);
  };

  const accountNames = useMemo(() => (performance ?? []).map((a) => a.account_name), [performance]);
  const selectedAccounts = chartAccounts ?? accountNames;

  // A date passes the sidebar Year/Month filters (empty = all).
  const inDateFilter = (date: string) => {
    const y = Number(date.slice(0, 4));
    const m = Number(date.slice(5, 7));
    return (!filterYears || filterYears.includes(y)) && (!filterMonths || filterMonths.includes(m));
  };

  const accountRows = useMemo(
    () => (returnRows ?? []).filter((r) => selectedAccounts.includes(r.account_name)),
    [returnRows, selectedAccounts]
  );
  const periodRows = useMemo(() => rowsForPeriod(accountRows, period), [accountRows, period]);
  const summary = useMemo(() => summarize(periodRows), [periodRows]);

  // Charts follow the Year/Month filters. The growth series is built from
  // every month (so the running total of deposits is right) and filtered after.
  const trackedRows = accountRows.filter((r) => r.flows_tracked);
  const untrackedSelected = [...new Set(accountRows.filter((r) => !r.flows_tracked).map((r) => r.account_name))];
  const growthPoints = growthSeries(trackedRows).filter((p) => inDateFilter(p.date));
  const chartMonths = combineByMonth(accountRows).filter((m) => inDateFilter(m.period_month));
  const filteredActivity = (activity ?? []).filter(
    (a) => selectedAccounts.includes(a.account_name) && inDateFilter(a.activity_date)
  );

  const investmentAccounts: InvestmentAccount[] = (performance ?? []).map((a) => {
    const first = (returnRows ?? [])
      .filter((r) => r.account_id === a.account_id)
      .reduce<string | null>((m, r) => (m === null || r.period_start < m ? r.period_start : m), null);
    return { account_id: a.account_id, account_name: a.account_name, first_snapshot: first };
  });
  const scheduleAccounts = investmentAccounts.filter((a) =>
    (MANUAL_CONTRIBUTION_ACCOUNTS as readonly string[]).includes(a.account_name)
  );

  if (perfLoading) {
    return <InvestmentsSkeleton />;
  }

  if (!performance || performance.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <Card className="max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-finance-blue/20">
              <TrendingUp className="h-6 w-6 text-finance-blue" />
            </div>
            <CardTitle>No Investment Data</CardTitle>
          </CardHeader>
          <CardContent className="text-center text-sm text-muted-foreground">
            Add monthly balance snapshots for your investment accounts via the
            Add Starting Balance page to see performance charts here.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SidebarFilters
        onReset={resetFilters}
        fields={
          <>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Year</label>
              <MultiSelectNumbers
                label="Years"
                options={available?.years ?? []}
                selected={filters.years}
                onChange={(years) => setFilters({ ...filters, years })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Month</label>
              <MultiSelect
                label="Months"
                options={availableMonthNames}
                selected={filters.months}
                onChange={(months) => setFilters({ ...filters, months })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Account</label>
              <MultiSelect
                label="Accounts"
                options={accountNames}
                selected={selectedAccounts}
                onChange={setChartAccounts}
              />
            </div>
          </>
        }
      />

      {returnsError ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Returns aren&apos;t available yet</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm text-muted-foreground">
            <p>
              The database functions for investment returns haven&apos;t been installed. Run{" "}
              <code>sql/03_investments.sql</code>, then section 10 of{" "}
              <code>sql/04_app_functions.sql</code>, in the Supabase SQL editor.
            </p>
            <p className="text-xs">{(returnsError as Error).message}</p>
          </CardContent>
        </Card>
      ) : returnsLoading ? (
        <InvestmentsSkeleton />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Summary and table cover the selected period; charts and activity follow the Year and Month filters.
            </p>
            <div className="flex flex-wrap gap-2">
              <SegmentedToggle options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
              <SegmentedToggle
                options={[
                  { value: "pct", label: "% Return" },
                  { value: "usd", label: "$ Return" },
                ]}
                value={showPct ? "pct" : "usd"}
                onChange={(v) => setShowPct(v === "pct")}
              />
            </div>
          </div>

          <ReturnsSummary summary={summary} />

          <AccountReturnsTable
            rows={periodRows}
            accountNames={accountNames.filter((n) => selectedAccounts.includes(n))}
            periodLabel={RETURN_PERIOD_LABELS[period]}
          />

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <GrowthChart
              points={growthPoints}
              colors={chartColors}
              note={
                untrackedSelected.length > 0
                  ? `${untrackedSelected.join(", ")} not included until contributions are entered.`
                  : undefined
              }
            />
            <MonthlyReturnChart months={chartMonths} colors={chartColors} showPct={showPct} />
          </div>
        </>
      )}

      <BalanceHistory
        accounts={performance}
        monthlyData={monthlyData ?? []}
        yearlyData={yearlyData ?? []}
        chartAccountNames={selectedAccounts}
      />

      {!returnsError && (
        <>
          <InvestmentActivity activity={filteredActivity} canEdit={!isDemoMode} />
          <ContributionScheduleCard
            scheduleAccounts={scheduleAccounts}
            allAccounts={investmentAccounts}
            schedules={schedules ?? []}
            canEdit={!isDemoMode}
          />
        </>
      )}
    </div>
  );
}
