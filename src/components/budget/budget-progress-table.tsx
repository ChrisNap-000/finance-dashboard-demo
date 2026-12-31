"use client";

import { Fragment, useState } from "react";
import type { TransactionRow } from "@/lib/queries/dashboard";
import { budgetStatus, type BudgetLine } from "@/lib/budget-calculations";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import {
  NotesTree,
  buildHierarchy,
} from "@/components/monthly-analysis/category-transactions-list";
import { STATUS_TEXT } from "@/components/budget/budget-summary-cards";

const STATUS_BAR = {
  ok: "bg-finance-green-light",
  warn: "bg-finance-orange",
  over: "bg-finance-red",
} as const;

interface BudgetProgressTableProps {
  lines: BudgetLine[];
  // P&L Expense transactions for the month, used for the expanded rows
  transactions: TransactionRow[];
  // Expense categories found on transactions; only these can be budgeted
  categoryOptions: string[];
  canEdit: boolean;
  onEdit: (category: string) => void;
}

export function BudgetProgressTable({
  lines,
  transactions,
  categoryOptions,
  canEdit,
  onEdit,
}: BudgetProgressTableProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (category: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });

  const totalBudget = lines.reduce((s, l) => s + (l.budget?.budget_amount ?? 0), 0);
  const totalSpent = lines.reduce((s, l) => s + l.spent, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By Category</CardTitle>
        <p className="text-xs text-muted-foreground">
          Most used first. Click a category to see its transactions.
        </p>
      </CardHeader>
      <CardContent>
        {lines.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No budgets or spending for this month.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="hidden w-[35%] sm:table-cell">Progress</TableHead>
                <TableHead className="text-right max-sm:hidden">Spent / Budget</TableHead>
                <TableHead className="text-right">Remaining</TableHead>
                {canEdit && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => {
                const isOpen = expanded.has(line.category);
                const budget = line.budget?.budget_amount ?? null;
                const pct = budget ? (line.spent / budget) * 100 : 0;
                const status = budgetStatus(pct);
                // Percentages inside the breakdown are a share of the
                // category's budget, or of its spending when unbudgeted.
                const basis = budget ?? line.spent;
                const notes = isOpen
                  ? (buildHierarchy(
                      transactions.filter((t) => (t.category || "Uncategorized") === line.category),
                      Math.abs(basis)
                    )[0]?.notes ?? [])
                  : [];

                return (
                  <Fragment key={line.category}>
                    <TableRow
                      className="cursor-pointer"
                      onClick={() => toggle(line.category)}
                    >
                      <TableCell className="font-medium max-sm:w-full max-sm:whitespace-normal">
                        <span className="flex items-center gap-1 max-sm:flex-wrap">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                          {line.category}
                          {budget == null && (
                            <Badge variant="outline" className="ml-1 text-[10px] text-muted-foreground">
                              Unbudgeted
                            </Badge>
                          )}
                          {budget != null && !categoryOptions.includes(line.category) && (
                            <Badge
                              variant="outline"
                              className="ml-1 text-[10px] text-finance-orange"
                              title="No transaction uses this category, so nothing counts against this budget. Delete it in Budget History."
                            >
                              Not on any transaction
                            </Badge>
                          )}
                        </span>
                        {/* Phones: progress and amounts under the name instead of in their own columns */}
                        <div className="mt-1.5 space-y-1 pl-5 font-normal sm:hidden">
                          {budget != null && (
                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full", STATUS_BAR[status])}
                                style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }}
                              />
                            </div>
                          )}
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {formatCurrency(line.spent)}
                            {budget != null ? (
                              <>
                                {" "}of {formatCurrency(budget)} ·{" "}
                                <span className={STATUS_TEXT[status]}>{pct.toFixed(0)}%</span>
                              </>
                            ) : (
                              " spent"
                            )}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {budget != null && (
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full", STATUS_BAR[status])}
                                style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }}
                              />
                            </div>
                            <span className={cn("w-10 text-right text-xs tabular-nums", STATUS_TEXT[status])}>
                              {pct.toFixed(0)}%
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums max-sm:hidden">
                        {formatCurrency(line.spent)}
                        {budget != null && (
                          <span className="text-muted-foreground"> / {formatCurrency(budget)}</span>
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          budget != null && budget - line.spent < 0 && STATUS_TEXT.over
                        )}
                      >
                        {budget != null ? formatCurrency(budget - line.spent) : "—"}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          {/* Only categories found on transactions can be budgeted */}
                          {categoryOptions.includes(line.category) && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${line.category} budget`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEdit(line.category);
                            }}
                          >
                            <Pencil />
                          </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                    {isOpen && (
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableCell colSpan={canEdit ? 5 : 4} className="whitespace-normal py-2 pl-6 max-sm:max-w-0 max-sm:px-1">
                          {notes.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No transactions this month.</p>
                          ) : (
                            <NotesTree
                              notes={notes}
                              pathPrefix={line.category}
                              expanded={expanded}
                              onToggle={toggle}
                              total={Math.abs(basis)}
                              amountClass="text-finance-red"
                              percentColumn={budget != null ? "% of Budget" : "% of Category"}
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
              <TableRow className="font-semibold hover:bg-transparent">
                <TableCell>
                  Total
                  <p className="text-xs font-normal tabular-nums text-muted-foreground sm:hidden">
                    {formatCurrency(totalSpent)} of {formatCurrency(totalBudget)}
                  </p>
                </TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="text-right tabular-nums max-sm:hidden">
                  {formatCurrency(totalSpent)}
                  <span className="font-normal text-muted-foreground"> / {formatCurrency(totalBudget)}</span>
                </TableCell>
                <TableCell
                  className={cn("text-right tabular-nums", totalBudget - totalSpent < 0 && STATUS_TEXT.over)}
                >
                  {formatCurrency(totalBudget - totalSpent)}
                </TableCell>
                {canEdit && <TableCell />}
              </TableRow>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
