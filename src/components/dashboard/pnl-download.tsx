"use client";

import { useMemo } from "react";
import type { PnlRow } from "@/lib/queries/dashboard";
import { sortMonthKeys } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

interface PnlDownloadProps {
  rows: PnlRow[];
}

export function PnlDownload({ rows }: PnlDownloadProps) {
  const csvContent = useMemo(() => {
    if (rows.length === 0) return null;

    const periodsSet = new Set<string>();
    const grouped = new Map<string, Record<string, number>>();

    for (const r of rows) {
      periodsSet.add(r.month_label);
      const key = `${r.account_name}|${r.transaction_type}|${r.category}|${r.vendor}`;
      const entry = grouped.get(key) ?? {};
      entry[r.month_label] = (entry[r.month_label] ?? 0) + r.amount;
      grouped.set(key, entry);
    }

    const periods = sortMonthKeys([...periodsSet]);
    const header = [
      "Account",
      "Transaction Type",
      "Category",
      "Vendor",
      ...periods,
      "Total",
    ];
    const csvRows = [header.join(",")];

    for (const [key, amounts] of grouped) {
      const [account, type, category, vendor] = key.split("|");
      const total = Object.values(amounts).reduce((s, v) => s + v, 0);
      const line = [
        `"${account}"`,
        `"${type}"`,
        `"${category}"`,
        `"${vendor}"`,
        ...periods.map((p) => (amounts[p] ?? 0).toFixed(2)),
        total.toFixed(2),
      ];
      csvRows.push(line.join(","));
    }

    return csvRows.join("\n");
  }, [rows]);

  if (!csvContent) return null;

  const handleDownload = () => {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pnl_breakdown.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex justify-end">
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={handleDownload}
      >
        <Download className="h-4 w-4" />
        Export P&L to CSV
      </Button>
    </div>
  );
}
