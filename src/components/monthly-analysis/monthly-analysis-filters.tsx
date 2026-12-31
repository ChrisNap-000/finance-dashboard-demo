"use client";

import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";
import { MultiSelect } from "@/components/ui/multi-select";
import { PeriodFilters } from "@/components/dashboard/period-filters";
import type { Period } from "@/types/filters";

interface MonthlyAnalysisFiltersProps {
  period: Period;
  categories: string[];
  categoryOptions: string[];
  availableYears: number[];
  availableMonths: number[];
  onPeriodChange: (period: Period) => void;
  onCategoriesChange: (categories: string[]) => void;
  onReset: () => void;
}

export function MonthlyAnalysisFilters({
  period,
  categories,
  categoryOptions,
  availableYears,
  availableMonths,
  onPeriodChange,
  onCategoriesChange,
  onReset,
}: MonthlyAnalysisFiltersProps) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">Filters</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 text-xs text-muted-foreground"
          onClick={onReset}
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PeriodFilters
          period={period}
          yearOptions={availableYears}
          monthOptions={availableMonths}
          onChange={onPeriodChange}
        />

        <div className="max-sm:col-span-3">
          <label className="mb-1 block text-xs text-muted-foreground">
            Category
          </label>
          <MultiSelect
            label="Categories"
            options={categoryOptions}
            selected={categories}
            onChange={onCategoriesChange}
          />
        </div>
      </div>
    </div>
  );
}
