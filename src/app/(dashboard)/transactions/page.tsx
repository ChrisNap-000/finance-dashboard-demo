"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import {
  useAvailableFilters,
  useFilteredTransactions,
} from "@/hooks/use-dashboard-data";
import { useActiveLoans } from "@/hooks/use-loans";
import { useLatestPeriod } from "@/hooks/use-latest-period";
import type { DashboardFilters } from "@/lib/queries/dashboard";
import type { Period } from "@/types/filters";
import { SidebarFilters } from "@/components/dashboard/sidebar-filters";
import { PeriodFilters } from "@/components/dashboard/period-filters";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  TransactionFilters,
  EMPTY_TRANSACTION_FILTERS,
  PNL_FLAG_OPTIONS,
  type TransactionFilterState,
} from "@/components/dashboard/transaction-filters";
import { TransactionsTable } from "@/components/dashboard/transactions-table";
import { Skeleton } from "@/components/ui/skeleton";

const UNCATEGORIZED = "Uncategorized";

function TransactionsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <Skeleton className="h-24 w-full max-w-sm" />
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}

export default function TransactionsPage() {
  const { data: available, isLoading: filtersLoading } = useAvailableFilters();
  const { latest, isLoading: latestLoading } = useLatestPeriod();

  // Until the user picks one, the period is the latest month with data and
  // the types are all of them.
  const [picked, setPicked] = useState<Period | null>(null);
  const [types, setTypes] = useState<string[] | null>(null);
  const period = picked ?? (latest && { ...latest, days: null });
  const transactionTypes = types ?? available?.types ?? [];

  const filters: DashboardFilters = {
    years: period ? [period.year] : [],
    months: period ? [period.month] : [],
    days: period?.days ?? [],
    transactionTypes,
  };

  const { data: transactions } = useFilteredTransactions(filters);
  const { data: activeLoans } = useActiveLoans();

  const [tableFilters, setTableFilters] = useState<TransactionFilterState>(
    EMPTY_TRANSACTION_FILTERS
  );
  const tableFiltersInitialized = useRef(false);

  // Rows with no category get a filter option of their own (same label as
  // Monthly Analysis), since get_available_filters only returns non-null ones.
  const categoryOptions = useMemo(
    () => [...(available?.categories ?? []), UNCATEGORIZED],
    [available]
  );
  // The filter tracks what the user unchecked, not what's checked, so a
  // category that shows up later (e.g. typed into a row) stays visible
  // instead of being silently filtered out.
  const [excludedCategories, setExcludedCategories] = useState<string[]>([]);

  useEffect(() => {
    if (!tableFiltersInitialized.current && available) {
      setTableFilters({
        vendor: "",
        category: [...available.categories],
        notes: "",
        pnlFlag: [...PNL_FLAG_OPTIONS],
      });
      tableFiltersInitialized.current = true;
    }
  }, [available]);

  const filteredTransactions = useMemo(() => {
    const vendorQuery = tableFilters.vendor.trim().toLowerCase();
    const notesQuery = tableFilters.notes.trim().toLowerCase();

    return (transactions ?? []).filter((txn) => {
      if (
        vendorQuery &&
        !(txn.vendor_name ?? "").toLowerCase().includes(vendorQuery)
      ) {
        return false;
      }
      if (excludedCategories.includes(txn.category || UNCATEGORIZED)) {
        return false;
      }
      if (
        notesQuery &&
        !(txn.notes ?? "").toLowerCase().includes(notesQuery)
      ) {
        return false;
      }
      const flagLabel = txn.pnl_flag ? "Included" : "Excluded";
      if (!tableFilters.pnlFlag.includes(flagLabel)) {
        return false;
      }
      return true;
    });
  }, [transactions, tableFilters, excludedCategories]);

  if (filtersLoading || latestLoading) {
    return <TransactionsSkeleton />;
  }

  const resetFilters = () => {
    if (!available) return;
    setPicked(null);
    setTypes(null);
    setTableFilters({
      vendor: "",
      category: [...(available.categories ?? [])],
      notes: "",
      pnlFlag: [...PNL_FLAG_OPTIONS],
    });
    setExcludedCategories([]);
  };

  return (
    <div className="space-y-6">
      <SidebarFilters
        onReset={resetFilters}
        fields={
          <>
            {period && (
              <PeriodFilters
                period={period}
                yearOptions={available?.years ?? []}
                monthOptions={available?.months ?? []}
                onChange={setPicked}
              />
            )}
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">
                Transaction Type
              </label>
              <MultiSelect
                label="Types"
                options={available?.types ?? []}
                selected={transactionTypes}
                onChange={setTypes}
              />
            </div>
          </>
        }
      >
        <TransactionFilters
          filters={{
            ...tableFilters,
            category: categoryOptions.filter((c) => !excludedCategories.includes(c)),
          }}
          onFiltersChange={(f) => {
            setExcludedCategories(categoryOptions.filter((c) => !f.category.includes(c)));
            setTableFilters(f);
          }}
          categories={categoryOptions}
        />
      </SidebarFilters>

      <TransactionsTable
        key={JSON.stringify(tableFilters)}
        transactions={filteredTransactions}
        activeLoans={activeLoans ?? []}
        categories={available?.categories ?? []}
        notes={available?.notes ?? []}
      />
    </div>
  );
}
