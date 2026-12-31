"use client";

import { formatCurrency } from "@/lib/format";
import { budgetStatus } from "@/lib/budget-calculations";
import { Card, CardContent } from "@/components/ui/card";
import { TILE_GRID } from "@/components/dashboard/kpi-cards";
import { cn } from "@/lib/utils";

interface BudgetSummaryCardsProps {
  // Income + Interest rows that pass the P&L rules, same as Monthly Analysis
  income: number;
  totalBudget: number;
  // All spending this month, budgeted or not
  totalSpent: number;
  unbudgetedSpent: number;
  budgetedCount: number;
  overCount: number;
  period: "past" | "current" | "future";
  // Days left in the month including today; only used for the current month
  daysLeft: number;
}

export const STATUS_TEXT = {
  ok: "text-finance-green-light",
  warn: "text-finance-orange",
  over: "text-finance-red",
} as const;

function SummaryCard({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint: string;
  className?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 max-sm:py-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-2xl font-bold tabular-nums max-sm:text-xl", className)}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export function BudgetSummaryCards({
  income,
  totalBudget,
  totalSpent,
  unbudgetedSpent,
  budgetedCount,
  overCount,
  period,
  daysLeft,
}: BudgetSummaryCardsProps) {
  const remaining = totalBudget - totalSpent;
  const pctUsed = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
  const saved = income - totalSpent;
  const soFar = period === "current" ? " so far" : "";

  // Row 1 is the month's cash flow, row 2 is how it compares to the budget.
  return (
    <div className={cn(TILE_GRID, "lg:grid-cols-3")}>
      <SummaryCard
        label="Income"
        value={formatCurrency(income)}
        className="text-finance-green-light"
        hint={`Income and interest${soFar}`}
      />
      <SummaryCard
        label="Expenses"
        value={formatCurrency(totalSpent)}
        className="text-finance-red"
        hint={
          unbudgetedSpent !== 0
            ? `${formatCurrency(unbudgetedSpent)} unbudgeted`
            : "All spending is budgeted"
        }
      />
      <SummaryCard
        label="Saved"
        value={formatCurrency(saved)}
        className={saved >= 0 ? "text-finance-green-light" : "text-finance-red"}
        hint={
          income > 0
            ? `${((saved / income) * 100).toFixed(1)}% of income saved${soFar}`
            : `No income${soFar === "" ? " this month" : " yet"}`
        }
      />
      <SummaryCard
        label="Budget"
        value={formatCurrency(totalBudget)}
        hint={`${budgetedCount} ${budgetedCount === 1 ? "category" : "categories"}`}
      />
      <SummaryCard
        label="Remaining"
        value={formatCurrency(remaining)}
        className={remaining < 0 ? STATUS_TEXT.over : undefined}
        hint={
          remaining < 0
            ? "Over budget"
            : period === "current"
              ? `${formatCurrency(remaining / daysLeft)} per day for ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`
              : period === "past"
                ? "Month closed"
                : "Month not started"
        }
      />
      <SummaryCard
        label="Used"
        value={totalBudget > 0 ? `${pctUsed.toFixed(1)}%` : "—"}
        className={totalBudget > 0 ? STATUS_TEXT[budgetStatus(pctUsed)] : undefined}
        hint={overCount > 0 ? `${overCount} over budget` : "None over budget"}
      />
    </div>
  );
}
