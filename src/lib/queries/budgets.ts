import type { SupabaseClient } from "@supabase/supabase-js";

export interface Budget {
  budget_id: number;
  category: string;
  budget_amount: number;
  // First of the month, "YYYY-MM-DD"
  effective_month: string;
  notes: string | null;
}

export interface BudgetInput {
  category: string;
  budget_amount: number;
  // Any date in the month; the database snaps it to the first.
  effective_month: string;
  notes?: string;
}

// Every version, oldest first. Small enough to resolve per month client-side
// (see resolveBudgets in lib/budget-calculations.ts).
export async function fetchBudgets(supabase: SupabaseClient): Promise<Budget[]> {
  const { data, error } = await supabase
    .from("dim_budget")
    .select("budget_id, category, budget_amount, effective_month, notes")
    .order("category")
    .order("effective_month");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => ({
    budget_id: Number(r.budget_id),
    category: r.category as string,
    budget_amount: Number(r.budget_amount),
    effective_month: r.effective_month as string,
    notes: (r.notes as string) ?? null,
  }));
}

// Every expense category (after overrides, P&L rules applied), so budgets
// use the exact text their spending carries.
export async function fetchBudgetCategoryOptions(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.rpc("get_budget_category_options");
  if (error) throw error;
  return (data ?? []).map((r: Record<string, unknown>) => r.category as string);
}

export async function upsertBudget(
  supabase: SupabaseClient,
  input: BudgetInput
): Promise<void> {
  const { error } = await supabase.rpc("upsert_budget", {
    p_category: input.category,
    p_budget_amount: input.budget_amount,
    p_effective_month: input.effective_month,
    p_notes: input.notes ?? null,
  });
  if (error) throw error;
}

export async function deleteBudget(
  supabase: SupabaseClient,
  budgetId: number
): Promise<void> {
  const { error } = await supabase.from("dim_budget").delete().eq("budget_id", budgetId);
  if (error) throw error;
}
