"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, ChevronsUpDown } from "lucide-react";

interface MultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  formatOption?: (option: string) => string;
}

export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  formatOption,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);

  const toggle = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter((s) => s !== option));
    } else {
      onChange([...selected, option]);
    }
  };

  const selectAll = () => onChange([...options]);
  const clearAll = () => onChange([]);

  const displayText =
    selected.length === options.length
      ? `All ${label}`
      : selected.length === 0
        ? `No ${label}`
        : `${selected.length} selected`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between text-left font-normal"
          >
            <span className="truncate">{displayText}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        }
      />
      <PopoverContent className="w-[220px] p-0" align="start">
        <div className="flex gap-1 border-b border-border p-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 flex-1 text-xs"
            onClick={selectAll}
          >
            All
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 flex-1 text-xs"
            onClick={clearAll}
          >
            None
          </Button>
        </div>
        <div className="max-h-60 overflow-y-auto p-1">
          {options.map((option) => (
            <button
              key={option}
              onClick={() => toggle(option)}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent",
                selected.includes(option) && "text-foreground"
              )}
            >
              <div
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary",
                  selected.includes(option)
                    ? "bg-primary text-primary-foreground"
                    : "opacity-50"
                )}
              >
                {selected.includes(option) && (
                  <Check className="h-3 w-3" />
                )}
              </div>
              <span>{formatOption ? formatOption(option) : option}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function MultiSelectNumbers({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: number[];
  selected: number[];
  onChange: (selected: number[]) => void;
}) {
  const strOptions = options.map(String);
  const strSelected = selected.map(String);

  return (
    <MultiSelect
      label={label}
      options={strOptions}
      selected={strSelected}
      onChange={(sel) => onChange(sel.map(Number))}
    />
  );
}
