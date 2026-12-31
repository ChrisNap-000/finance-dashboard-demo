"use client";

import { Fragment, type CSSProperties } from "react";
import type { PnlNode } from "@/types/pnl";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight } from "lucide-react";

interface PnlTreeRowProps {
  node: PnlNode;
  periods: string[];
  // The one amount column phones show: a period, or anything else for the total
  phoneColumn: string;
  depth: number;
  path: string;
  expandedPaths: Set<string>;
  onToggle: (path: string) => void;
  // True when an ancestor's open branch is accented, so this row carries the
  // same left bar.
  inAccentedBranch?: boolean;
}

const levelStyles: Record<string, string> = {
  account: "font-bold text-foreground",
  type: "font-semibold text-foreground",
  category: "font-medium text-foreground",
  notes: "text-foreground",
  vendor: "text-muted-foreground",
};

const levelBg: Record<string, string> = {
  account: "bg-secondary/60",
  type: "bg-secondary/30",
  category: "",
  notes: "",
  vendor: "",
};

// Same row-tracking accent as Monthly Analysis: hovering tints the row green
// and draws a green bar on its left edge. The sticky label cell needs an
// opaque tint so scrolled amounts don't show through it.
const HOVER_ROW = "group hover:bg-primary/10";
const HOVER_STICKY_CELL =
  "group-hover:bg-[color-mix(in_oklch,var(--primary)_10%,var(--card))] group-hover:shadow-[inset_3px_0_0_var(--primary)]";
const ACCENT_BAR = "shadow-[inset_3px_0_0_var(--primary)]";

// Account and type rows are auto-expanded on load, so an open-branch accent
// on them would just be always on. Only branches opened below them get it.
const AUTO_OPEN_LEVELS = new Set(["account", "type"]);

export function PnlTreeRow({
  node,
  periods,
  phoneColumn,
  depth,
  path,
  expandedPaths,
  onToggle,
  inAccentedBranch = false,
}: PnlTreeRowProps) {
  const hasChildren = node.children.length > 0;
  const isExpanded = expandedPaths.has(path);
  // This row and everything under it get the bar when it (or an ancestor
  // below the auto-open levels) is expanded.
  const accented =
    inAccentedBranch || (isExpanded && hasChildren && !AUTO_OPEN_LEVELS.has(node.level));

  return (
    <>
      <TableRow
        className={cn(
          "border-b border-border/50 transition-colors",
          HOVER_ROW,
          levelBg[node.level]
        )}
      >
        <td
          className={cn(
            // On phones the name takes the space the amount leaves, and wraps
            "sticky left-0 py-2 pr-4 max-sm:w-full pl-[calc(var(--depth)*24px+16px)] max-sm:pr-1 max-sm:pl-[calc(var(--depth)*14px+4px)]",
            levelBg[node.level] || "bg-card",
            HOVER_STICKY_CELL,
            accented && ACCENT_BAR,
            levelStyles[node.level]
          )}
          style={{ "--depth": depth } as CSSProperties}
        >
          <span className="flex items-center gap-1.5">
            {hasChildren ? (
              <button
                onClick={() => onToggle(path)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-accent"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}
            <span className="min-w-0 max-sm:wrap-anywhere">
              {/* Plaid categories like RENT_AND_UTILITIES have no spaces, so allow a break after each underscore */}
              {node.label.split("_").map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && (
                    <>
                      _<wbr />
                    </>
                  )}
                  {part}
                </Fragment>
              ))}
            </span>
          </span>
        </td>
        {periods.map((p) => (
          <td
            key={p}
            className={cn(
              "px-4 py-2 text-right tabular-nums max-sm:px-2 max-sm:whitespace-nowrap",
              p !== phoneColumn && "max-sm:hidden",
              levelStyles[node.level]
            )}
          >
            {formatCurrency(node.amounts[p] ?? 0)}
          </td>
        ))}
        <td
          className={cn(
            "px-4 py-2 text-right font-bold tabular-nums max-sm:px-2 max-sm:whitespace-nowrap",
            periods.includes(phoneColumn) && "max-sm:hidden",
            levelStyles[node.level]
          )}
        >
          {formatCurrency(node.total)}
        </td>
      </TableRow>
      {isExpanded &&
        node.children.map((child) => (
          <PnlTreeRow
            key={child.label}
            node={child}
            periods={periods}
            phoneColumn={phoneColumn}
            depth={depth + 1}
            path={`${path}/${child.label}`}
            expandedPaths={expandedPaths}
            onToggle={onToggle}
            inAccentedBranch={accented}
          />
        ))}
    </>
  );
}
