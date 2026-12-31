import type { Budget } from "@/lib/queries/budgets";
import type { PnlRow } from "@/lib/queries/dashboard";

export type BudgetStatus = "ok" | "warn" | "over";

export interface BudgetLine {
  category: string;
  // null = spending with no budget in force (Unbudgeted)
  budget: Budget | null;
  spent: number;
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

// The budget in force for a month is each category's latest version with
// effective_month on or before it. Same rule as get_budget_vs_actual in
// sql/05_budgets_and_subscriptions.sql.
export function resolveBudgets(
  budgets: Budget[],
  year: number,
  month: number
): Map<string, Budget> {
  const target = monthKey(year, month);
  const result = new Map<string, Budget>();
  for (const b of budgets) {
    if (b.effective_month > target) continue;
    const current = result.get(b.category);
    if (!current || b.effective_month > current.effective_month) {
      result.set(b.category, b);
    }
  }
  return result;
}

// Net spending per category from P&L rows (Expense only, so refunds within a
// category reduce it). pnlRows already follow overrides, is_pnl_included and
// the pending toggle, so these totals agree with Monthly Analysis.
export function spendingByCategory(pnlRows: PnlRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of pnlRows) {
    if (r.transaction_type !== "Expense") continue;
    map.set(r.category, (map.get(r.category) ?? 0) - r.amount);
  }
  return map;
}

// Budgeted categories sorted by share used (highest first), then
// Unbudgeted spending by amount. A 0 budget means "no longer budgeted".
export function buildBudgetLines(
  inForce: Map<string, Budget>,
  spending: Map<string, number>
): BudgetLine[] {
  const budgeted: BudgetLine[] = [];
  for (const [category, budget] of inForce) {
    if (budget.budget_amount <= 0) continue;
    budgeted.push({ category, budget, spent: spending.get(category) ?? 0 });
  }
  budgeted.sort(
    (a, b) => b.spent / b.budget!.budget_amount - a.spent / a.budget!.budget_amount
  );

  const unbudgeted: BudgetLine[] = [];
  for (const [category, spent] of spending) {
    const budget = inForce.get(category);
    if (budget && budget.budget_amount > 0) continue;
    if (spent === 0) continue;
    unbudgeted.push({ category, budget: null, spent });
  }
  unbudgeted.sort((a, b) => b.spent - a.spent);

  return [...budgeted, ...unbudgeted];
}

export function budgetStatus(pctUsed: number): BudgetStatus {
  if (pctUsed > 100) return "over";
  if (pctUsed >= 80) return "warn";
  return "ok";
}
