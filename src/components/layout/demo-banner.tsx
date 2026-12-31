"use client";

import { useDemo } from "@/components/providers/demo-provider";
import { Button } from "@/components/ui/button";
import { Info, X } from "lucide-react";

export function DemoBanner() {
  const { isDemoMode, canExitDemo, exitDemoMode } = useDemo();

  if (!isDemoMode) return null;

  return (
    <div className="flex items-center gap-3 rounded-lg border border-finance-green/30 bg-finance-green/10 px-4 py-2 text-sm max-sm:gap-2 max-sm:px-3 max-sm:py-1">
      <Info className="h-4 w-4 shrink-0 text-finance-green-light" />
      <span className="text-finance-green-light">
        Demo Mode
        <span className="max-sm:hidden"> &mdash; viewing sample data. No real data is shown or saved.</span>
      </span>
      {canExitDemo && (
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto h-6 w-6 text-finance-green-light hover:text-foreground"
          onClick={exitDemoMode}
        >
          <X className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}
