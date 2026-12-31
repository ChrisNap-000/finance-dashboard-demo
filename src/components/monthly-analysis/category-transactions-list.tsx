"use client";

import { useCallback, useMemo, useState } from "react";
import type { TransactionRow } from "@/lib/queries/dashboard";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronDown, ChevronRight } from "lucide-react";
import { PendingBadge } from "@/components/pending-badge";

type Variant = "expense" | "income";

interface CategoryTransactionsListProps {
  transactions: TransactionRow[];
  // Total across the passed-in (already category-filtered) transactions —
  // every percentage in this hierarchy is "share of what's currently shown,"
  // consistent with the KPI cards above.
  total: number;
  variant: Variant;
  // What `total` represents. Defaults to the variant's own total; the
  // expenses list can be switched to "income" to follow the donut toggle.
  percentBasis?: Variant;
  // Overrides the basis caption, e.g. when the income basis is last month's.
  basisCaption?: string;
}

const BASIS_TEXT: Record<Variant, { column: string; caption: string }> = {
  expense: { column: "% of Total Spending", caption: "% of total spending" },
  income: { column: "% of Total Income", caption: "% of total income" },
};

const VARIANT_TEXT: Record<
  Variant,
  { title: string; empty: string; amountClass: string }
> = {
  expense: {
    title: "Expenses by Category",
    empty: "No expense transactions for this month.",
    amountClass: "text-finance-red",
  },
  income: {
    title: "Income by Category",
    empty: "No income transactions for this month.",
    amountClass: "text-finance-green",
  },
};

const NO_NOTES = "No Notes";

export interface VendorGroup {
  vendor: string;
  total: number;
  percent: number;
  transactions: TransactionRow[];
}

export interface NoteGroup {
  note: string;
  total: number;
  percent: number;
  count: number;
  vendors: VendorGroup[];
}

export interface CategoryGroup {
  category: string;
  total: number;
  percent: number;
  count: number;
  notes: NoteGroup[];
}

function percentOf(amount: number, total: number): number {
  return total > 0 ? (Math.abs(amount) / total) * 100 : 0;
}

function formatPercent(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

// Largest magnitude first — works for both negative expenses and positive income.
function byMagnitude(a: { total: number }, b: { total: number }): number {
  return Math.abs(b.total) - Math.abs(a.total);
}

function sumAmounts(txns: TransactionRow[]): number {
  return txns.reduce((sum, t) => sum + t.amount, 0);
}

export function buildHierarchy(transactions: TransactionRow[], total: number): CategoryGroup[] {
  const byCategory = new Map<string, Map<string, Map<string, TransactionRow[]>>>();
  for (const t of transactions) {
    const category = t.category || "Uncategorized";
    const note = t.notes?.trim() || NO_NOTES;
    const vendor = t.vendor_name || "Unknown";
    if (!byCategory.has(category)) byCategory.set(category, new Map());
    const byNote = byCategory.get(category)!;
    if (!byNote.has(note)) byNote.set(note, new Map());
    const byVendor = byNote.get(note)!;
    const list = byVendor.get(vendor) ?? [];
    list.push(t);
    byVendor.set(vendor, list);
  }

  const categories: CategoryGroup[] = [];
  for (const [category, byNote] of byCategory) {
    const notes: NoteGroup[] = [];
    for (const [note, byVendor] of byNote) {
      const vendors: VendorGroup[] = [];
      for (const [vendor, txns] of byVendor) {
        const vendorTotal = sumAmounts(txns);
        vendors.push({
          vendor,
          total: vendorTotal,
          percent: percentOf(vendorTotal, total),
          transactions: [...txns].sort((a, b) =>
            b.transaction_date.localeCompare(a.transaction_date)
          ),
        });
      }
      vendors.sort(byMagnitude);
      const noteTotal = vendors.reduce((s, v) => s + v.total, 0);
      notes.push({
        note,
        total: noteTotal,
        percent: percentOf(noteTotal, total),
        count: vendors.reduce((s, v) => s + v.transactions.length, 0),
        vendors,
      });
    }
    notes.sort(byMagnitude);
    const categoryTotal = notes.reduce((s, n) => s + n.total, 0);
    categories.push({
      category,
      total: categoryTotal,
      percent: percentOf(categoryTotal, total),
      count: notes.reduce((s, n) => s + n.count, 0),
      notes,
    });
  }
  categories.sort(byMagnitude);
  return categories;
}

// Row-tracking accent: hovering any row tints it and draws a bar on its left
// edge so the eye can follow the record across to the amount.
const TRACK_ROW =
  "transition-colors hover:bg-primary/10 hover:shadow-[inset_3px_0_0_var(--primary)]";

interface GroupHeaderProps {
  open: boolean;
  onToggle: () => void;
  label: string;
  italic?: boolean;
  count: number;
  percent: number;
  total: number;
  amountClass: string;
  size: "lg" | "md" | "sm";
}

function GroupHeader({
  open,
  onToggle,
  label,
  italic,
  count,
  percent,
  total,
  amountClass,
  size,
}: GroupHeaderProps) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <button
      onClick={onToggle}
      className={cn(
        "flex w-full items-center text-sm",
        TRACK_ROW,
        size === "lg" ? "px-4 py-2.5 font-medium" : "px-3 py-2",
        // Open groups keep a persistent accent so the open path stays visible.
        open && "bg-primary/5"
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Chevron
          className={cn(
            "shrink-0 text-muted-foreground",
            size === "lg" ? "h-3.5 w-3.5" : "h-3 w-3"
          )}
        />
        <span
          title={label}
          className={cn("truncate", italic && "italic text-muted-foreground")}
        >
          {label}
        </span>
        <span className="shrink-0 text-xs font-normal text-muted-foreground">({count})</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-3 pl-3">
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatPercent(percent)}
        </span>
        <span className={cn("tabular-nums", amountClass)}>{formatCurrency(total)}</span>
      </span>
    </button>
  );
}

interface TransactionTableProps {
  transactions: TransactionRow[];
  amountClass: string;
  // Percentage column heading and denominator; leave out for no percentage column
  percentColumn?: string;
  total?: number;
}

// One row per transaction: the innermost level of the drill-down. Shared by
// Monthly Analysis, Budget and Subscriptions so they look and behave the same.
export function TransactionTable({ transactions, total, amountClass, percentColumn }: TransactionTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Date</TableHead>
          <TableHead>Account</TableHead>
          {percentColumn && <TableHead className="text-right max-sm:hidden">{percentColumn}</TableHead>}
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {transactions.map((t) => (
          <TableRow key={t.transaction_id} className={cn("even:bg-muted/30", TRACK_ROW)}>
            <TableCell className="whitespace-nowrap">
              {formatDate(t.transaction_date)}
              {t.is_pending && <PendingBadge />}
            </TableCell>
            <TableCell>{t.account_name}</TableCell>
            {percentColumn && (
              <TableCell className="text-right tabular-nums text-muted-foreground max-sm:hidden">
                {formatPercent(percentOf(t.amount, total ?? 0))}
              </TableCell>
            )}
            <TableCell className={cn("text-right tabular-nums", amountClass)}>
              {formatCurrency(t.amount)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

interface NotesTreeProps {
  notes: NoteGroup[];
  // Expansion keys are pathPrefix + NUL + note (+ NUL + vendor), so callers
  // can keep one expanded-set across several trees.
  pathPrefix: string;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  // Denominator for every percentage in the tree
  total: number;
  amountClass: string;
  percentColumn: string;
}

// Notes -> Vendor -> individual transactions, the levels under a category.
// Shared by Monthly Analysis and the Budget tab.
export function NotesTree({
  notes,
  pathPrefix,
  expanded,
  onToggle,
  total,
  amountClass,
  percentColumn,
}: NotesTreeProps) {
  return (
    <div className="space-y-1">
      {notes.map((n) => {
        const notePath = `${pathPrefix}\u0000${n.note}`;
        const nOpen = expanded.has(notePath);
        return (
          <div
            key={notePath}
            className={cn(
              "overflow-hidden rounded-md border border-border/60",
              nOpen && "border-l-2 border-l-primary"
            )}
          >
            <GroupHeader
              open={nOpen}
              onToggle={() => onToggle(notePath)}
              label={n.note}
              italic={n.note === NO_NOTES}
              count={n.count}
              percent={n.percent}
              total={n.total}
              amountClass={amountClass}
              size="md"
            />

            {nOpen && (
              <div className="space-y-1 border-t border-border/60 p-2 pl-6 max-sm:pl-2">
                {n.vendors.map((v) => {
                  const vendorPath = `${notePath}\u0000${v.vendor}`;
                  const vOpen = expanded.has(vendorPath);
                  return (
                    <div
                      key={vendorPath}
                      className={cn(
                        "overflow-hidden rounded-md border border-border/40",
                        vOpen && "border-l-2 border-l-primary"
                      )}
                    >
                      <GroupHeader
                        open={vOpen}
                        onToggle={() => onToggle(vendorPath)}
                        label={v.vendor}
                        count={v.transactions.length}
                        percent={v.percent}
                        total={v.total}
                        amountClass={amountClass}
                        size="sm"
                      />

                      {vOpen && (
                        <div className="border-t border-border/40 pl-6 max-sm:pl-0">
                          <TransactionTable
                            transactions={v.transactions}
                            total={total}
                            amountClass={amountClass}
                            percentColumn={percentColumn}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CategoryTransactionsList({
  transactions,
  total,
  variant,
  percentBasis = variant,
  basisCaption,
}: CategoryTransactionsListProps) {
  const text = VARIANT_TEXT[variant];
  const basisText = BASIS_TEXT[percentBasis];
  const categories = useMemo(
    () => buildHierarchy(transactions, total),
    [transactions, total]
  );
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{text.title}</CardTitle>
          {variant === "expense" && (
            <span className="rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground">
              Percentages shown as {basisCaption ?? basisText.caption}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.empty}</p>
        ) : (
          categories.map((cat) => {
            const catPath = cat.category;
            const catOpen = expanded.has(catPath);
            return (
              <div
                key={catPath}
                className={cn(
                  "overflow-hidden rounded-lg border border-border",
                  catOpen && "border-l-2 border-l-primary"
                )}
              >
                <GroupHeader
                  open={catOpen}
                  onToggle={() => toggle(catPath)}
                  label={cat.category}
                  count={cat.count}
                  percent={cat.percent}
                  total={cat.total}
                  amountClass={text.amountClass}
                  size="lg"
                />

                {catOpen && (
                  <div className="border-t border-border p-2 pl-6 max-sm:pl-2">
                    <NotesTree
                      notes={cat.notes}
                      pathPrefix={catPath}
                      expanded={expanded}
                      onToggle={toggle}
                      total={total}
                      amountClass={text.amountClass}
                      percentColumn={basisText.column}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
