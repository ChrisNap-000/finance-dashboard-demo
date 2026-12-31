"use client";

import { useMemo, useState } from "react";
import type { Budget } from "@/lib/queries/budgets";
import { useDeleteBudget } from "@/hooks/use-budgets";
import { formatCurrency, formatMonthYearFromParts } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronRight, History, Trash2 } from "lucide-react";

interface BudgetHistoryProps {
  budgets: Budget[];
  canEdit: boolean;
}

function monthLabel(effectiveMonth: string): string {
  const [y, m] = effectiveMonth.split("-").map(Number);
  return formatMonthYearFromParts(m, y);
}

// Collapsed by default: a one-line bar above the category table. Opens into a
// compact grid, one block per category with its versions newest first.
export function BudgetHistory({ budgets, canEdit }: BudgetHistoryProps) {
  const mutation = useDeleteBudget();
  const [open, setOpen] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, Budget[]>();
    for (const b of budgets) {
      const list = map.get(b.category) ?? [];
      list.push(b);
      map.set(b.category, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, list]) => ({
        category,
        versions: [...list].sort((a, b) => b.effective_month.localeCompare(a.effective_month)),
      }));
  }, [budgets]);

  const handleDelete = (b: Budget) => {
    const ok = window.confirm(
      `Delete the ${b.category} budget starting ${monthLabel(b.effective_month)} (${formatCurrency(b.budget_amount)})? ` +
        "Months it covered will fall back to the previous version, if any."
    );
    if (ok) mutation.mutate(b.budget_id);
  };

  return (
    <Card className="py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm hover:bg-muted/40">
          <ChevronRight
            className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-90")}
          />
          <History className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">Budget History</span>
          <span className="text-xs text-muted-foreground">
            {budgets.length} {budgets.length === 1 ? "version" : "versions"} across {groups.length}{" "}
            {groups.length === 1 ? "category" : "categories"}
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t border-border px-4 py-3">
            <p className="mb-3 text-xs text-muted-foreground">
              Each version applies from its month until the next one.
            </p>
            {groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">No budgets yet.</p>
            ) : (
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                {groups.map(({ category, versions }) => (
                  <div key={category} className="min-w-0">
                    <p className="text-sm font-semibold">{category}</p>
                    {versions.map((b) => (
                      <div key={b.budget_id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-muted-foreground" title={b.notes ?? undefined}>
                          from {monthLabel(b.effective_month)}
                          {b.notes && ` · ${b.notes}`}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span className="tabular-nums">{formatCurrency(b.budget_amount)}</span>
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Delete ${category} budget from ${monthLabel(b.effective_month)}`}
                              onClick={() => handleDelete(b)}
                              disabled={mutation.isPending}
                            >
                              <Trash2 />
                            </Button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {mutation.error && (
              <p className="mt-2 text-sm text-destructive">{(mutation.error as Error).message}</p>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
