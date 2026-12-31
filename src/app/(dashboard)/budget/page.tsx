"use client";

import { useMemo, useState } from "react";
import {
  useAvailableFilters,
  useFilteredTransactions,
  useMonthlyCashflow,
  usePnlBreakdown,
} from "@/hooks/use-dashboard-data";
import { useBudgetCategoryOptions, useBudgets } from "@/hooks/use-budgets";
import { useDemo } from "@/components/providers/demo-provider";
import type { DashboardFilters, MonthlyCashflowRow } from "@/lib/queries/dashboard";
import type { YearMonth } from "@/hooks/use-latest-period";
import type { Period } from "@/types/filters";
import {
  buildBudgetLines,
  resolveBudgets,
  spendingByCategory,
} from "@/lib/budget-calculations";
import { MONTH_NAMES } from "@/config/constants";
import { BudgetSummaryCards } from "@/components/budget/budget-summary-cards";
import { BudgetProgressTable } from "@/components/budget/budget-progress-table";
import { BudgetHistory } from "@/components/budget/budget-history";
import { BudgetEditDialog } from "@/components/budget/budget-edit-dialog";
import { PeriodFilters } from "@/components/dashboard/period-filters";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Info, Plus } from "lucide-react";

// Live mode defaults to the calendar month, unlike Monthly Analysis:
// tracking the month in progress is the point, even before anything posts.
function currentPeriod(): YearMonth {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

// Latest month with data, used in demo mode where the data stops at a fixed month.
function latestPeriod(cashflow: MonthlyCashflowRow[] | undefined): YearMonth | null {
  if (!cashflow || cashflow.length === 0) return null;
  const key = cashflow.reduce((max, r) => (r.sort_key > max ? r.sort_key : max), cashflow[0].sort_key);
  const [year, month] = key.split("-").map(Number);
  return { year, month };
}

function BudgetSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16 w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}

export default function BudgetPage() {
  const { isDemoMode } = useDemo();
  const canEdit = !isDemoMode;
  const { data: available, isLoading: filtersLoading } = useAvailableFilters();
  const { data: budgets, isLoading: budgetsLoading } = useBudgets();
  const { data: categoryOptions } = useBudgetCategoryOptions();

  // Demo data stops at a fixed month, so demo mode opens on the latest month
  // with data. Empty years disables this query, so it only runs in demo mode.
  const demoCashflowFilters: DashboardFilters = useMemo(
    () => ({ years: isDemoMode ? (available?.years ?? []) : [], months: [], days: [], transactionTypes: [] }),
    [isDemoMode, available]
  );
  const { data: demoCashflow, isLoading: demoCashflowLoading } = useMonthlyCashflow(demoCashflowFilters);

  const [picked, setPicked] = useState<Period | null>(null);
  const defaultPeriod = (isDemoMode && latestPeriod(demoCashflow)) || currentPeriod();
  const year = picked?.year ?? defaultPeriod.year;
  const month = picked?.month ?? defaultPeriod.month;
  const days = picked?.days ?? null;
  const today = new Date();
  const [dialog, setDialog] = useState<{ open: boolean; category?: string; key: number }>({
    open: false,
    key: 0,
  });

  const yearOptions = [...new Set([...(available?.years ?? []), today.getFullYear(), year])].sort(
    (a, b) => b - a
  );

  const filters: DashboardFilters = useMemo(
    () => ({ years: [year], months: [month], days: days ?? [], transactionTypes: [] }),
    [year, month, days]
  );
  const { data: pnlRows, isLoading: pnlLoading } = usePnlBreakdown(filters);
  const { data: transactions } = useFilteredTransactions(filters);

  const lines = useMemo(
    () =>
      buildBudgetLines(
        resolveBudgets(budgets ?? [], year, month),
        spendingByCategory(pnlRows ?? [])
      ),
    [budgets, pnlRows, year, month]
  );

  // Same P&L rules as the Expense rows in pnlRows
  const expenseTransactions = useMemo(
    () => (transactions ?? []).filter((t) => t.pnl_flag && t.transaction_type === "Expense"),
    [transactions]
  );

  if (filtersLoading || budgetsLoading || pnlLoading || (isDemoMode && demoCashflowLoading)) {
    return <BudgetSkeleton />;
  }

  const budgeted = lines.filter((l) => l.budget);
  const totalBudget = budgeted.reduce((s, l) => s + l.budget!.budget_amount, 0);
  const totalSpent = lines.reduce((s, l) => s + l.spent, 0);
  const income = (pnlRows ?? [])
    .filter((r) => r.transaction_type === "Income" || r.transaction_type === "Interest")
    .reduce((s, r) => s + r.amount, 0);
  const unbudgetedSpent = lines.filter((l) => !l.budget).reduce((s, l) => s + l.spent, 0);
  const overCount = budgeted.filter((l) => l.spent > l.budget!.budget_amount).length;

  const daysInMonth = new Date(year, month, 0).getDate();
  const viewed = year * 12 + month;
  const current = today.getFullYear() * 12 + today.getMonth() + 1;
  const period = viewed === current ? "current" : viewed < current ? "past" : "future";
  const dayOfMonth = period === "current" ? today.getDate() : period === "past" ? daysInMonth : 0;
  const ym = `${year}-${String(month).padStart(2, "0")}`;

  const openDialog = (category?: string) =>
    setDialog((d) => ({ open: true, category, key: d.key + 1 }));

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid w-full grid-cols-3 gap-3 sm:w-[30rem]">
            <PeriodFilters
              period={{ year, month, days }}
              yearOptions={yearOptions}
              monthOptions={MONTH_NAMES.map((_, i) => i + 1)}
              onChange={setPicked}
            />
          </div>
          {canEdit && (
            <Button onClick={() => openDialog()}>
              <Plus />
              Edit budget
            </Button>
          )}
        </div>

        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span>
              {period === "current"
                ? `Day ${dayOfMonth} of ${daysInMonth}`
                : period === "past"
                  ? "Full month"
                  : "Not started"}
            </span>
            <span>{Math.round((dayOfMonth / daysInMonth) * 100)}% of month elapsed</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-muted-foreground/60"
              style={{ width: `${(dayOfMonth / daysInMonth) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {isDemoMode && (
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Info className="h-5 w-5 shrink-0 text-finance-blue" />
            <p className="text-sm text-muted-foreground">
              Editing budgets is not available in demo mode. Demo data covers January 2025 through March 2026.
            </p>
          </CardContent>
        </Card>
      )}

      {canEdit && (budgets ?? []).length === 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm text-muted-foreground">
              No budgets yet. Add one per category to start tracking spending against it.
            </p>
            <Button variant="outline" onClick={() => openDialog()}>
              <Plus />
              Add your first budget
            </Button>
          </CardContent>
        </Card>
      )}

      <BudgetSummaryCards
        income={income}
        totalBudget={totalBudget}
        totalSpent={totalSpent}
        unbudgetedSpent={unbudgetedSpent}
        budgetedCount={budgeted.length}
        overCount={overCount}
        period={period}
        daysLeft={daysInMonth - dayOfMonth + 1}
      />

      <BudgetHistory budgets={budgets ?? []} canEdit={canEdit} />

      <BudgetProgressTable
        lines={lines}
        transactions={expenseTransactions}
        canEdit={canEdit}
        categoryOptions={categoryOptions ?? []}
        onEdit={openDialog}
      />

      {canEdit && (
        <BudgetEditDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
          budgets={budgets ?? []}
          categories={categoryOptions ?? []}
          defaultMonth={ym}
          defaultCategory={dialog.category}
        />
      )}
    </div>
  );
}
