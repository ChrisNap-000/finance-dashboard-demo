"use client";

import { Button } from "@/components/ui/button";

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border">
      {options.map((o, i) => (
        <Button
          key={o.value}
          variant={value === o.value ? "default" : "ghost"}
          size="sm"
          className={
            options.length === 1
              ? ""
              : i === 0
                ? "rounded-r-none"
                : i === options.length - 1
                  ? "rounded-l-none"
                  : "rounded-none"
          }
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}
