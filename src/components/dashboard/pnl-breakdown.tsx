"use client";

import { useMemo, useState, useCallback, useEffect } from "react";
import type { PnlRow } from "@/lib/queries/dashboard";
import type { PnlNode } from "@/types/pnl";
import { formatCurrency, sortMonthKeys } from "@/lib/format";
import { PnlTreeRow } from "./pnl-tree-row";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const TOTAL = "Total";

interface PnlBreakdownProps {
  rows: PnlRow[];
}

type Level = "account" | "type" | "category" | "notes" | "vendor";

const LEVEL_LABELS: Record<Level, string> = {
  account: "Account",
  type: "Transaction Type",
  category: "Category",
  notes: "Notes",
  vendor: "Vendor",
};

const ALL_LEVELS: Level[] = ["account", "type", "category", "notes", "vendor"];

// Account is available but off by default; it can be re-enabled from the
// Dimensions picker.
const DEFAULT_LEVELS: Level[] = ["type", "category", "notes", "vendor"];

// P&L reading order: income side first, then expenses. Any other type
// follows alphabetically.
const NO_NOTES = "No Notes";

const TYPE_ORDER = ["Income", "Interest", "Expense"];

function typeRank(label: string): number {
  const i = TYPE_ORDER.indexOf(label);
  return i === -1 ? TYPE_ORDER.length : i;
}

function buildTree(rows: PnlRow[], levels: Level[]): PnlNode[] {
  if (levels.length === 0 || rows.length === 0) return [];

  const currentLevel = levels[0];
  const remainingLevels = levels.slice(1);

  const keyFn = (r: PnlRow): string => {
    switch (currentLevel) {
      case "account": return r.account_name;
      case "type": return r.transaction_type;
      case "category": return r.category;
      // Rows cached from before the notes column existed have no value here.
      case "notes": return r.notes || NO_NOTES;
      case "vendor": return r.vendor;
    }
  };

  const groups = new Map<string, PnlRow[]>();
  for (const row of rows) {
    const key = keyFn(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const nodes: PnlNode[] = [];
  for (const [label, groupRows] of groups) {
    const amounts: Record<string, number> = {};
    let total = 0;
    for (const r of groupRows) {
      amounts[r.month_label] = (amounts[r.month_label] ?? 0) + r.amount;
      total += r.amount;
    }

    nodes.push({
      label,
      level: currentLevel,
      amounts,
      total,
      children: buildTree(groupRows, remainingLevels),
    });
  }

  return nodes.sort((a, b) => {
    if (currentLevel === "type") {
      return typeRank(a.label) - typeRank(b.label) || a.label.localeCompare(b.label);
    }
    // Untagged transactions sit after the named notes.
    if (currentLevel === "notes") {
      return Number(a.label === NO_NOTES) - Number(b.label === NO_NOTES) || a.label.localeCompare(b.label);
    }
    return a.label.localeCompare(b.label);
  });
}

export function PnlBreakdown({ rows }: PnlBreakdownProps) {
  const [selectedLevels, setSelectedLevels] = useState<string[]>(
    DEFAULT_LEVELS.map((l) => LEVEL_LABELS[l])
  );
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [hasAutoExpanded, setHasAutoExpanded] = useState(false);

  const activeLevels = useMemo(
    () => ALL_LEVELS.filter((l) => selectedLevels.includes(LEVEL_LABELS[l])),
    [selectedLevels]
  );

  const tree = useMemo(() => buildTree(rows, activeLevels), [rows, activeLevels]);

  const periods = useMemo(() => {
    const keys = new Set<string>();
    for (const r of rows) keys.add(r.month_label);
    return sortMonthKeys([...keys]);
  }, [rows]);

  // Phones have room for one amount column, so they show the total or one month.
  const [pickedColumn, setPickedColumn] = useState(TOTAL);
  // A filter change can remove the picked month.
  const phoneColumn = periods.includes(pickedColumn) ? pickedColumn : TOTAL;

  const grandTotal = useMemo(
    () => rows.reduce((sum, r) => sum + r.amount, 0),
    [rows]
  );

  const grandTotalByPeriod = useMemo(() => {
    const result: Record<string, number> = {};
    for (const r of rows) {
      result[r.month_label] = (result[r.month_label] ?? 0) + r.amount;
    }
    return result;
  }, [rows]);

  useEffect(() => {
    if (hasAutoExpanded || tree.length === 0) return;
    // Open everything down to the category rows (account and type levels),
    // whichever of those dimensions are active.
    const paths = new Set<string>();
    const expand = (nodes: PnlNode[], parent: string) => {
      for (const node of nodes) {
        if (node.level !== "account" && node.level !== "type") continue;
        const path = parent ? `${parent}/${node.label}` : node.label;
        paths.add(path);
        expand(node.children, path);
      }
    };
    expand(tree, "");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time auto-expand when data first arrives; user toggles take over after that
    setExpandedPaths(paths);
    setHasAutoExpanded(true);
  }, [tree, hasAutoExpanded]);

  const toggleExpand = useCallback((path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">P&L Breakdown</CardTitle>
          <div className="grid w-full grid-cols-2 gap-2 sm:block sm:w-64">
            <div className="sm:hidden">
              <Select value={phoneColumn} onValueChange={(v) => v && setPickedColumn(v)}>
                <SelectTrigger className="w-full text-sm" aria-label="Month to show">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[TOTAL, ...periods].map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <MultiSelect
              label="Dimensions"
              options={ALL_LEVELS.map((l) => LEVEL_LABELS[l])}
              selected={selectedLevels}
              onChange={setSelectedLevels}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-b border-border">
              <TableHead className="sticky left-0 min-w-[200px] bg-card max-sm:min-w-0">
                Category
              </TableHead>
              {periods.map((p) => (
                <TableHead
                  key={p}
                  className={cn("min-w-[120px] text-right max-sm:min-w-0", p !== phoneColumn && "max-sm:hidden")}
                >
                  {p}
                </TableHead>
              ))}
              <TableHead
                className={cn("min-w-[120px] text-right max-sm:min-w-0 font-bold", phoneColumn !== TOTAL && "max-sm:hidden")}
              >
                Total
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tree.map((node) => (
              <PnlTreeRow
                key={node.label}
                node={node}
                periods={periods}
                phoneColumn={phoneColumn}
                depth={0}
                path={node.label}
                expandedPaths={expandedPaths}
                onToggle={toggleExpand}
              />
            ))}
            <TableRow className="border-t-2 border-finance-green/30 bg-finance-green/10">
              <td className="sticky left-0 bg-finance-green/10 px-4 py-2 font-bold max-sm:px-2 text-finance-green-light">
                Grand Total
              </td>
              {periods.map((p) => (
                <td
                  key={p}
                  className={cn(
                    "px-4 py-2 text-right font-bold text-finance-green-light max-sm:px-2 max-sm:whitespace-nowrap",
                    p !== phoneColumn && "max-sm:hidden"
                  )}
                >
                  {formatCurrency(grandTotalByPeriod[p] ?? 0)}
                </td>
              ))}
              <td
                className={cn(
                  "px-4 py-2 text-right font-bold text-finance-green-light max-sm:px-2 max-sm:whitespace-nowrap",
                  phoneColumn !== TOTAL && "max-sm:hidden"
                )}
              >
                {formatCurrency(grandTotal)}
              </td>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
