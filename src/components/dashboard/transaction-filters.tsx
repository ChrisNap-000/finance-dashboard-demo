"use client";

import { Input } from "@/components/ui/input";
import { MultiSelect } from "@/components/ui/multi-select";

export const PNL_FLAG_OPTIONS = ["Included", "Excluded"] as const;

export interface TransactionFilterState {
  vendor: string;
  category: string[];
  notes: string;
  pnlFlag: string[];
}

export const EMPTY_TRANSACTION_FILTERS: TransactionFilterState = {
  vendor: "",
  category: [],
  notes: "",
  pnlFlag: [],
};

interface TransactionFiltersProps {
  filters: TransactionFilterState;
  onFiltersChange: (filters: TransactionFilterState) => void;
  categories: string[];
}

export function TransactionFilters({
  filters,
  onFiltersChange,
  categories,
}: TransactionFiltersProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          Vendor
        </label>
        <Input
          placeholder="Search vendor..."
          value={filters.vendor}
          onChange={(e) =>
            onFiltersChange({ ...filters, vendor: e.target.value })
          }
        />
      </div>

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          Category
        </label>
        <MultiSelect
          label="Categories"
          options={categories}
          selected={filters.category}
          onChange={(category) => onFiltersChange({ ...filters, category })}
        />
      </div>

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          Notes
        </label>
        <Input
          placeholder="Search notes..."
          value={filters.notes}
          onChange={(e) =>
            onFiltersChange({ ...filters, notes: e.target.value })
          }
        />
      </div>

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          P&amp;L Flag
        </label>
        <MultiSelect
          label="Flags"
          options={[...PNL_FLAG_OPTIONS]}
          selected={filters.pnlFlag}
          onChange={(pnlFlag) => onFiltersChange({ ...filters, pnlFlag })}
        />
      </div>
    </div>
  );
}
