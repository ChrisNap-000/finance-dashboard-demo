"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAvailableFilters,
  usePnlBreakdown,
  useFilteredTransactions,
} from "@/hooks/use-dashboard-data";
import { useLatestPeriod } from "@/hooks/use-latest-period";
import type { DashboardFilters, TransactionRow } from "@/lib/queries/dashboard";
import type { Period } from "@/types/filters";
import { MonthlyAnalysisFilters } from "@/components/monthly-analysis/monthly-analysis-filters";
import { MonthlyKpiCards } from "@/components/monthly-analysis/monthly-kpi-cards";
import { SpendingDonutChart, type Basis } from "@/components/monthly-analysis/spending-donut-chart";
import { CategoryTransactionsList } from "@/components/monthly-analysis/category-transactions-list";
import { Skeleton } from "@/components/ui/skeleton";
import { MONTH_NAMES } from "@/config/constants";
import { formatCurrency } from "@/lib/format";

function MonthlyAnalysisSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-24 w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}

export default function MonthlyAnalysisPage() {
  const { data: available, isLoading: filtersLoading } = useAvailableFilters();
  const { latest, isLoading: latestLoading } = useLatestPeriod();

  // Until the user picks one, the period is the latest month with data.
  const [picked, setPicked] = useState<Period | null>(null);
  const period = picked ?? (latest && { ...latest, days: null });
  const year = period?.year ?? null;
  const month = period?.month ?? null;
  const days = period?.days ?? null;
  const [categories, setCategories] = useState<string[]>([]);
  // Shared by the donut toggle and the expenses list percentages.
  const [spendBasis, setSpendBasis] = useState<Basis>("income");
  // Mid-month, paychecks may not all have landed yet, so "share of income"
  // can look over budget. This swaps in last month's income as the
  // denominator — current calendar month only, and off by default.
  const [usePriorIncome, setUsePriorIncome] = useState(false);
  // Optional written-in estimate for when last month was unusually high or
  // low. Blank (or not a positive number) falls back to last month's income.
  const [incomeEstimate, setIncomeEstimate] = useState("");

  const filters: DashboardFilters = useMemo(
    () => ({
      years: year != null ? [year] : [],
      months: month != null ? [month] : [],
      days: days ?? [],
      transactionTypes: [],
    }),
    [year, month, days]
  );

  const { data: pnlRows } = usePnlBreakdown(filters);
  const { data: transactions } = useFilteredTransactions(filters);

  const today = new Date();
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth() + 1;
  const prevPeriod =
    month == null || year == null
      ? null
      : month === 1
        ? { year: year - 1, month: 12 }
        : { year, month: month - 1 };

  // Empty years disables the query, so last month is only fetched while
  // viewing the current month.
  const prevYear = isCurrentMonth ? prevPeriod?.year : undefined;
  const prevMonth = isCurrentMonth ? prevPeriod?.month : undefined;
  const prevFilters: DashboardFilters = useMemo(
    () => ({
      years: prevYear != null ? [prevYear] : [],
      months: prevMonth != null ? [prevMonth] : [],
      days: [],
      transactionTypes: [],
    }),
    [prevYear, prevMonth]
  );
  const { data: prevPnlRows } = usePnlBreakdown(prevFilters);

  // Category values are free text (Plaid's own categories, manual edits, or
  // this app's CATEGORIES enum) — derive the filter's universe from what's
  // actually in the data rather than assuming a fixed list.
  const categoryOptions = useMemo(() => {
    if (!pnlRows) return [];
    const set = new Set<string>();
    for (const r of pnlRows) {
      set.add(r.category);
    }
    return [...set].sort();
  }, [pnlRows]);

  // Default to "all categories for this period" whenever the period changes
  // (including on first load), but leave a manual deselection alone across
  // incidental refetches within the same period.
  const lastPeriodKey = useRef<string | null>(null);
  useEffect(() => {
    if (year == null || month == null || !pnlRows) return;
    const periodKey = `${year}-${month}`;
    if (lastPeriodKey.current !== periodKey) {
      setCategories(categoryOptions);
      setUsePriorIncome(false);
      setIncomeEstimate("");
      lastPeriodKey.current = periodKey;
    }
  }, [year, month, pnlRows, categoryOptions]);

  // All three KPIs, the donut, and the hierarchy below all respect the
  // category filter, so every number on the page always agrees with
  // whatever categories are currently selected.
  const kpis = useMemo(() => {
    if (!pnlRows) return { income: 0, spending: 0, net_cash_flow: 0 };
    let income = 0;
    let spending = 0;
    for (const r of pnlRows) {
      if (!categories.includes(r.category)) continue;
      if (r.transaction_type === "Interest" || r.transaction_type === "Income") {
        income += r.amount;
      }
      if (r.transaction_type === "Expense") {
        spending += r.amount;
      }
    }
    return { income, spending, net_cash_flow: income + spending };
  }, [pnlRows, categories]);

  // Last month's income under the same category filter. Its categories can
  // differ from this month's, so only drop the ones the user deselected
  // here rather than requiring a match in this month's list.
  const priorIncome = useMemo(() => {
    let income = 0;
    for (const r of prevPnlRows ?? []) {
      if (categoryOptions.includes(r.category) && !categories.includes(r.category)) continue;
      if (r.transaction_type === "Interest" || r.transaction_type === "Income") {
        income += r.amount;
      }
    }
    return income;
  }, [prevPnlRows, categories, categoryOptions]);

  const usingPriorIncome = usePriorIncome && isCurrentMonth;
  const parsedEstimate = Number(incomeEstimate);
  const usingEstimate = usingPriorIncome && incomeEstimate !== "" && parsedEstimate > 0;
  const incomeBasis = usingEstimate
    ? parsedEstimate
    : usingPriorIncome
      ? priorIncome
      : kpis.income;

  const categorySpend = useMemo(() => {
    if (!pnlRows) return [];
    const map = new Map<string, number>();
    for (const r of pnlRows) {
      if (r.transaction_type !== "Expense") continue;
      if (!categories.includes(r.category)) continue;
      map.set(r.category, (map.get(r.category) ?? 0) + Math.abs(r.amount));
    }
    return [...map.entries()].map(([category, amount]) => ({ category, amount }));
  }, [pnlRows, categories]);

  // Both hierarchies follow the same P&L rules as the KPI cards: only
  // pnl_flag rows, with income covering Income + Interest types.
  const { expenseTransactions, incomeTransactions } = useMemo(() => {
    const expense: TransactionRow[] = [];
    const income: TransactionRow[] = [];
    for (const t of transactions ?? []) {
      if (!t.pnl_flag) continue;
      if (!categories.includes(t.category || "Uncategorized")) continue;
      if (t.transaction_type === "Expense") expense.push(t);
      else if (t.transaction_type === "Income" || t.transaction_type === "Interest") income.push(t);
    }
    return { expenseTransactions: expense, incomeTransactions: income };
  }, [transactions, categories]);

  if (filtersLoading || latestLoading || period == null) {
    return <MonthlyAnalysisSkeleton />;
  }

  const resetFilters = () => {
    if (!latest) return;
    setPicked(null);
    // If the month or days change, the period-change effect above resets
    // categories once the full month's data arrives (clearing the key makes
    // it fire for a day-only change too). If nothing changes, no data
    // arrives to trigger it, so reset directly here.
    if (latest.year === year && latest.month === month && days == null) {
      setCategories(categoryOptions);
    } else {
      lastPeriodKey.current = null;
    }
  };

  return (
    <div className="space-y-6">
      <MonthlyAnalysisFilters
        period={period}
        // A day filter can leave some of the month's categories with no rows,
        // dropping them from the options. Keep their selection for when
        // the days widen again.
        categories={categories.filter((c) => categoryOptions.includes(c))}
        categoryOptions={categoryOptions}
        availableYears={available?.years ?? []}
        availableMonths={available?.months ?? []}
        onPeriodChange={setPicked}
        onCategoriesChange={(sel) =>
          setCategories([...categories.filter((c) => !categoryOptions.includes(c)), ...sel])
        }
        onReset={resetFilters}
      />

      <MonthlyKpiCards kpis={kpis} />

      <SpendingDonutChart
        data={categorySpend}
        income={incomeBasis}
        basis={spendBasis}
        onBasisChange={setSpendBasis}
        priorIncome={
          isCurrentMonth && prevPeriod
            ? {
                enabled: usePriorIncome,
                onChange: setUsePriorIncome,
                monthName: MONTH_NAMES[prevPeriod.month - 1],
                monthIncome: priorIncome,
                estimate: incomeEstimate,
                onEstimateChange: setIncomeEstimate,
              }
            : undefined
        }
      />

      <CategoryTransactionsList
        variant="income"
        transactions={incomeTransactions}
        total={Math.abs(kpis.income)}
      />

      <CategoryTransactionsList
        variant="expense"
        transactions={expenseTransactions}
        total={Math.abs(spendBasis === "income" ? incomeBasis : kpis.spending)}
        percentBasis={spendBasis === "income" ? "income" : "expense"}
        basisCaption={
          spendBasis === "income" && usingPriorIncome && prevPeriod
            ? usingEstimate
              ? `% of estimated income (${formatCurrency(parsedEstimate)})`
              : `% of ${MONTH_NAMES[prevPeriod.month - 1]} income (${formatCurrency(priorIncome)})`
            : undefined
        }
      />
    </div>
  );
}
