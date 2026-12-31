"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RotateCcw, ChevronDown, ChevronUp, Filter } from "lucide-react";
import { cn } from "@/lib/utils";

interface SidebarFiltersProps {
  onReset: () => void;
  // Cells of the filter grid (each a labelled control)
  fields: ReactNode;
  children?: ReactNode;
}

export function SidebarFilters({
  onReset,
  fields,
  children,
}: SidebarFiltersProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 text-sm font-semibold text-foreground sm:pointer-events-none"
        >
          <Filter className="h-3.5 w-3.5 sm:hidden" />
          Filters
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 sm:hidden" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 sm:hidden" />
          )}
        </button>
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

      <div
        className={cn("mt-4 space-y-3", !open && "hidden sm:block")}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fields}
        </div>

        {children}
      </div>
    </div>
  );
}
