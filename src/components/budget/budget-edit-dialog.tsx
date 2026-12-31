"use client";

import { useState } from "react";
import type { Budget } from "@/lib/queries/budgets";
import { useUpsertBudget } from "@/hooks/use-budgets";
import { resolveBudgets } from "@/lib/budget-calculations";
import { formatCurrency } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface BudgetEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budgets: Budget[];
  // Categories that can be budgeted, from useBudgetCategoryOptions()
  categories: string[];
  // "YYYY-MM", the month being viewed
  defaultMonth: string;
  defaultCategory?: string;
}

// Mounted fresh each time it opens (see the key in the page), so the form
// starts from the current values.
export function BudgetEditDialog({
  open,
  onOpenChange,
  budgets,
  categories,
  defaultMonth,
  defaultCategory,
}: BudgetEditDialogProps) {
  const mutation = useUpsertBudget();

  const currentFor = (category: string, ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    return resolveBudgets(budgets, y, m).get(category) ?? null;
  };

  const initialCategory: string =
    defaultCategory && categories.includes(defaultCategory)
      ? defaultCategory
      : (categories[0] ?? "");
  const [category, setCategory] = useState(initialCategory);
  const [month, setMonth] = useState(defaultMonth);
  const [amount, setAmount] = useState(() => {
    const b = currentFor(initialCategory, defaultMonth);
    return b ? String(b.budget_amount) : "";
  });
  const [notes, setNotes] = useState("");

  const current = month ? currentFor(category, month) : null;
  const parsed = Number(amount);
  const valid = category !== "" && amount !== "" && Number.isFinite(parsed) && parsed >= 0 && /^\d{4}-\d{2}$/.test(month);

  const handleCategoryChange = (value: string) => {
    setCategory(value);
    const b = month ? currentFor(value, month) : null;
    setAmount(b ? String(b.budget_amount) : "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    mutation.mutate(
      {
        category,
        budget_amount: Math.round(parsed * 100) / 100,
        effective_month: `${month}-01`,
        notes: notes.trim() || undefined,
      },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Edit budget</DialogTitle>
            <DialogDescription>
              The new amount applies from the chosen month onward. Earlier months keep the budget they had.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label>Category</Label>
            <Select value={category} onValueChange={(v) => v && handleCategoryChange(String(v))}>
              <SelectTrigger className="w-full text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="budgetAmount">Monthly budget</Label>
              <Input
                id="budgetAmount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="effectiveMonth">Effective from</Label>
              <Input
                id="effectiveMonth"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="budgetNotes">Notes</Label>
            <Textarea
              id="budgetNotes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional, e.g. Raised after promotion"
              rows={2}
            />
          </div>

          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            {category === ""
              ? "No categories found on your transactions yet. Categories come from your transactions and their overrides."
              : current
              ? `${category} is currently ${formatCurrency(current.budget_amount)} (since ${current.effective_month.slice(0, 7)}). ` +
                (current.effective_month.slice(0, 7) === month
                  ? "Saving replaces that version."
                  : "Saving adds a new version.")
              : `${category} has no budget for this month yet. Set 0 later to stop budgeting it.`}
          </p>

          {mutation.error && (
            <p className="text-sm text-destructive">{(mutation.error as Error).message}</p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
