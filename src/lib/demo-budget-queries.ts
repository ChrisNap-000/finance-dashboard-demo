import type { Budget } from "@/lib/queries/budgets";
import { loadDemoFilteredTransactions } from "@/lib/demo-queries";

let budgetsCache: Budget[] | null = null;

export async function loadDemoBudgets(): Promise<Budget[]> {
  if (budgetsCache) return budgetsCache;
  const res = await fetch("/data/demo_budgets.json");
  budgetsCache = await res.json();
  return budgetsCache!;
}

// Same rule as get_budget_category_options: categories on Expense rows that
// pass the P&L rules (demo data has no overrides).
export async function loadDemoBudgetCategoryOptions(): Promise<string[]> {
  const txns = await loadDemoFilteredTransactions({ years: [], months: [], days: [], transactionTypes: [] });
  const set = new Set<string>();
  for (const t of txns) {
    if (t.transaction_type === "Expense" && t.pnl_flag && t.category?.trim()) set.add(t.category);
  }
  return [...set].sort();
}
